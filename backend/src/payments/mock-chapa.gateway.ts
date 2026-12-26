import { ServiceUnavailableException } from '@nestjs/common';
import {
  InitializePaymentInput,
  InitializePaymentResult,
  PaymentGateway,
  PaymentResolution,
  PaymentWebhookEvent,
  VerifiedPaymentResult,
  VerifyPaymentInput,
} from './payment-gateway';

export class MockChapaGateway implements PaymentGateway {
  readonly provider = 'mock' as const;

  constructor(
    private readonly outcomes: Readonly<Record<string, PaymentResolution>> = {},
  ) {}

  initializePayment(
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult> {
    // Use a real page in the frontend so the sandbox flow is clickable in a
    // browser. The page calls POST /payments/:reference/verify for the result.
    const frontendUrl = (
      process.env.FRONTEND_URL ?? 'http://localhost:5173'
    ).replace(/\/+$/, '');
    return Promise.resolve({
      checkoutUrl: `${frontendUrl}/mock-checkout/${encodeURIComponent(input.merchantReference)}`,
    });
  }

  verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPaymentResult> {
    const scenarioStatus =
      input.scenario === 'success'
        ? 'SUCCEEDED'
        : input.scenario === 'failure'
          ? 'FAILED'
          : input.scenario === 'pending'
            ? 'PENDING'
            : undefined;
    return Promise.resolve({
      status: this.outcomes[input.orderId] ?? scenarioStatus ?? 'PENDING',
      merchantReference: input.merchantReference,
      amountCents: input.amountCents,
      currency: input.currency,
    });
  }

  cancelPayment(input: VerifyPaymentInput): Promise<VerifiedPaymentResult> {
    const outcome = this.outcomes[input.orderId] ?? 'FAILED';
    return Promise.resolve({
      status: outcome,
      merchantReference: input.merchantReference,
      amountCents: input.amountCents,
      currency: input.currency,
    });
  }

  handleWebhook(): Promise<PaymentWebhookEvent> {
    return Promise.reject(
      new ServiceUnavailableException(
        'Webhook delivery is available only when CHAPA_ENV=chapa.',
      ),
    );
  }
}
