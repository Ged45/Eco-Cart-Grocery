import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import {
  InitializePaymentInput,
  InitializePaymentResult,
  PaymentGateway,
  PaymentWebhookEvent,
  VerifiedPaymentResult,
  VerifyPaymentInput,
} from './payment-gateway';

interface ChapaInitializeResponse {
  status?: unknown;
  data?: {
    checkout_url?: unknown;
  };
}

interface ChapaVerifyResponse {
  status?: unknown;
  data?: {
    merchant_reference?: unknown;
    /** Some older Chapa examples use this misspelled key. */
    merchant_referece?: unknown;
    amount?: unknown;
    /** Chapa fee that can be added to the amount the customer pays. */
    service_fee?: unknown;
    currency?: unknown;
    status?: unknown;
  };
}

interface ChapaWebhookPayload {
  webhook_type?: unknown;
  event?: unknown;
  merchant_reference?: unknown;
  mode?: unknown;
}

const REQUEST_TIMEOUT_MS = 10_000;

@Injectable()
export class LiveChapaGateway implements PaymentGateway {
  private readonly logger = new Logger(LiveChapaGateway.name);
  readonly provider = 'chapa' as const;
  readonly mode: 'test' | 'live';
  private readonly baseUrl: string;
  private readonly secretKey: string;
  private readonly webhookSecret: string;
  private readonly callbackUrl: string;
  private readonly returnUrl: string;

  constructor(config: ConfigService) {
    const mode = config.get<string>('CHAPA_MODE') ?? 'test';
    if (mode !== 'test' && mode !== 'live') {
      throw new Error('CHAPA_MODE must be either test or live.');
    }
    this.mode = mode;
    this.baseUrl = requiredHttpsUrl(config, 'CHAPA_BASE_URL');
    this.secretKey = requiredConfig(config, 'CHAPA_SECRET_KEY');
    this.webhookSecret = requiredConfig(config, 'CHAPA_WEBHOOK_SECRET');
    this.callbackUrl = requiredHttpsUrl(config, 'CHAPA_CALLBACK_URL');
    this.returnUrl = requiredHttpsUrl(config, 'CHAPA_RETURN_URL');
  }

  async initializePayment(
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult> {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 100) {
      throw new BadGatewayException(
        'Chapa requires an order amount of at least 100 cents.',
      );
    }

    const response = await this.request<ChapaInitializeResponse>(
      '/v2/payments/hosted',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify({
          amount: input.amountCents,
          currency: input.currency,
          merchant_reference: input.merchantReference,
          customer: {
            email: input.customer.email,
            first_name: input.customer.firstName,
            last_name: input.customer.lastName,
            phone_number: normalizeChapaPhoneNumber(input.customer.phoneNumber),
          },
          callback_url: this.callbackUrl,
          return_url: this.returnUrl,
          meta: { order_id: input.orderId },
        }),
      },
    );

    const checkoutUrl = response.data?.checkout_url;
    if (
      response.status !== 'success' ||
      typeof checkoutUrl !== 'string' ||
      !this.isHttpsUrl(checkoutUrl)
    ) {
      throw new BadGatewayException(
        'Chapa returned an invalid payment initialization response.',
      );
    }

    return { checkoutUrl };
  }

  async verifyPayment(
    input: VerifyPaymentInput,
  ): Promise<VerifiedPaymentResult> {
    const response = await this.request<ChapaVerifyResponse>(
      `/v2/payments/${encodeURIComponent(input.merchantReference)}/verify`,
      { method: 'GET' },
    );
    return this.toVerifiedResult(response, input);
  }

  async cancelPayment(
    input: VerifyPaymentInput,
  ): Promise<VerifiedPaymentResult> {
    let response: ChapaVerifyResponse;
    try {
      response = await this.request<ChapaVerifyResponse>(
        `/v2/payments/${encodeURIComponent(input.merchantReference)}/cancel`,
        { method: 'PUT' },
      );
    } catch (error) {
      if (error instanceof BadGatewayException) {
        return this.verifyPayment(input);
      }
      throw error;
    }

    return this.toVerifiedResult(response, input);
  }

  handleWebhook(
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<PaymentWebhookEvent> {
    return Promise.resolve().then(() => {
      this.verifyWebhookSignature(rawBody, signature);

      let payload: ChapaWebhookPayload;
      try {
        payload = JSON.parse(rawBody.toString('utf8')) as ChapaWebhookPayload;
      } catch {
        throw new BadGatewayException('Chapa webhook body is not valid JSON.');
      }

      if (
        payload.webhook_type !== 'payment' ||
        typeof payload.event !== 'string' ||
        !payload.event.startsWith('payment.') ||
        typeof payload.merchant_reference !== 'string' ||
        payload.merchant_reference.length === 0
      ) {
        throw new BadGatewayException('Chapa webhook payload is invalid.');
      }

      if (
        payload.mode !== undefined &&
        payload.mode !== 'live' &&
        payload.mode !== 'test'
      ) {
        throw new BadGatewayException('Chapa webhook mode is invalid.');
      }

      return {
        merchantReference: payload.merchant_reference,
        mode: payload.mode,
      };
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(new URL(path, this.baseUrl), {
        ...init,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          ...init.headers,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Chapa could not be reached. Retry using the same idempotency key.',
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayException('Chapa returned an invalid response body.');
    }

    if (!response.ok || !payload || typeof payload !== 'object') {
      throw new BadGatewayException('Chapa payment request was rejected.');
    }

    return payload as T;
  }

  private verifyWebhookSignature(
    rawBody: Buffer,
    signature: string | undefined,
  ): void {
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new BadGatewayException('Chapa webhook signature is invalid.');
    }

    const expected = createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest();
    const received = Buffer.from(signature, 'hex');

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new BadGatewayException('Chapa webhook signature is invalid.');
    }
  }

  private isHttpsUrl(value: string): boolean {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }

  private toVerifiedResult(
    response: ChapaVerifyResponse,
    input: VerifyPaymentInput,
  ): VerifiedPaymentResult {
    const payment = response.data;
    if (response.status !== 'success' || !payment) {
      throw new BadGatewayException(
        'Chapa returned an invalid payment state response.',
      );
    }

    // Compare values, not their text form. Chapa can return the amount as a
    // numeric string, the currency in lower case, and the status in lower case.
    // Some older Chapa responses misspell merchant_reference as merchant_referece.
    const chapaReference =
      readReference(payment.merchant_reference) ??
      readReference(payment.merchant_referece);
    const chapaAmount = readAmountCents(payment.amount);
    const chapaServiceFee = readAmountCents(payment.service_fee);
    const chapaCurrency = readCurrency(payment.currency);
    const chapaStatus = readStatus(payment.status);
    const expectedCurrency = readCurrency(input.currency);

    const mismatches: string[] = [];
    if (
      chapaReference === null ||
      chapaReference.toUpperCase() !==
        input.merchantReference.trim().toUpperCase()
    ) {
      mismatches.push('merchant_reference');
    }
    // Chapa can add its service fee to the amount the customer pays, so the
    // verified amount is the order total plus the reported service fee.
    const amountMatches =
      chapaAmount !== null &&
      (chapaAmount === input.amountCents ||
        (chapaServiceFee !== null &&
          chapaServiceFee > 0 &&
          chapaAmount - chapaServiceFee === input.amountCents));
    if (!amountMatches) {
      mismatches.push('amount');
    }
    if (chapaCurrency === null || chapaCurrency !== expectedCurrency) {
      mismatches.push('currency');
    }
    if (chapaStatus === null) {
      mismatches.push('status');
    }
    if (mismatches.length > 0) {
      this.logger.warn(
        `Chapa verification mismatch (${mismatches.join(', ')}): ` +
          `stored={merchantReference:${describeValue(input.merchantReference)}, ` +
          `amountCents:${describeValue(input.amountCents)}, ` +
          `currency:${describeValue(input.currency)}} ` +
          `chapa={merchant_reference:${describeValue(payment.merchant_reference)}, ` +
          `merchant_referece:${describeValue(payment.merchant_referece)}, ` +
          `amount:${describeValue(payment.amount)}, ` +
          `service_fee:${describeValue(payment.service_fee)}, ` +
          `currency:${describeValue(payment.currency)}, ` +
          `status:${describeValue(payment.status)}}`,
      );
      throw new BadGatewayException(
        `Chapa payment state did not match the stored attempt (${mismatches.join(', ')}).`,
      );
    }

    let status: VerifiedPaymentResult['status'];
    switch (chapaStatus) {
      case 'SUCCESS':
        status = 'SUCCEEDED';
        break;
      case 'PENDING':
      case 'AUTH_NEEDED':
        status = 'PENDING';
        break;
      case 'FAILED':
      case 'CANCELLED':
      case 'CANCELED':
      case 'INCOMPLETE':
      case 'BLOCKED':
        status = 'FAILED';
        break;
      default:
        throw new BadGatewayException(
          'Chapa returned an unsupported payment status.',
        );
    }

    return {
      status,
      merchantReference: input.merchantReference,
      amountCents: input.amountCents,
      currency: input.currency,
    };
  }
}

export function normalizeChapaPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  // Already international (Ethiopia country code).
  if (digits.startsWith('251') && digits.length === 12) {
    return digits;
  }
  // International form with a leading international prefix (00251...).
  if (digits.startsWith('00251') && digits.length === 14) {
    return digits.slice(2);
  }
  // Local 10-digit form (09.../07...).
  if (digits.length === 10 && (digits.startsWith('09') || digits.startsWith('07'))) {
    return `251${digits.slice(1)}`;
  }
  // 9-digit local form (9.../7...).
  if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('7'))) {
    return `251${digits}`;
  }
  return digits;
}

function readReference(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readAmountCents(value: unknown): number | null {
  // v2 returns integer cents. Older responses returned the amount in major
  // units as a decimal number or string (for example 59.99 for 5999 cents).
  // An integer value is always cents; a decimal value is converted to cents.
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return null;
    }
    if (Number.isSafeInteger(value)) {
      return value;
    }
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 1e-6 || !Number.isSafeInteger(cents)) {
      return null;
    }
    return cents;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
    if (/^\d+\.\d{1,2}$/.test(trimmed)) {
      const cents = Math.round(Number(trimmed) * 100);
      return Number.isSafeInteger(cents) ? cents : null;
    }
    return null;
  }
  return null;
}

function readCurrency(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

function readStatus(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

function describeValue(value: unknown): string {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  const kind = Array.isArray(value) ? 'array' : typeof value;
  let text: string;
  try {
    text = JSON.stringify(value) ?? String(value);
  } catch {
    text = String(value);
  }
  if (text.length > 120) {
    text = `${text.slice(0, 120)}...`;
  }
  return `${kind}:${text}`;
}

function requiredConfig(config: ConfigService, key: string): string {
  const value = config.get<string>(key)?.trim();
  if (!value) {
    throw new Error(`${key} is required when CHAPA_ENV=chapa.`);
  }
  return value;
}

function requiredHttpsUrl(config: ConfigService, key: string): string {
  const value = requiredConfig(config, key);
  try {
    if (new URL(value).protocol !== 'https:') {
      throw new Error();
    }
  } catch {
    throw new Error(`${key} must be a valid HTTPS URL.`);
  }
  return value;
}
