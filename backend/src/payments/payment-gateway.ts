export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export type GatewayProvider = 'mock' | 'chapa';
export type PaymentResolution = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface PaymentCustomer {
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
}

export interface InitializePaymentInput {
  orderId: string;
  merchantReference: string;
  idempotencyKey: string;
  amountCents: number;
  currency: string;
  customer: PaymentCustomer;
}

export interface InitializePaymentResult {
  checkoutUrl: string;
}

export type PaymentTestScenario = 'success' | 'failure' | 'pending';

export interface VerifyPaymentInput {
  orderId: string;
  merchantReference: string;
  amountCents: number;
  currency: string;
  /** Sandbox only: lets a tester pick a success, failure, or pending result. */
  scenario?: PaymentTestScenario;
}

export interface VerifiedPaymentResult {
  status: PaymentResolution;
  merchantReference: string;
  amountCents: number;
  currency: string;
}

export interface PaymentWebhookEvent {
  merchantReference: string;
  mode?: 'test' | 'live';
}

export interface PaymentGateway {
  readonly provider: GatewayProvider;
  readonly mode?: 'test' | 'live';
  initializePayment(
    input: InitializePaymentInput,
  ): Promise<InitializePaymentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPaymentResult>;
  cancelPayment(input: VerifyPaymentInput): Promise<VerifiedPaymentResult>;
  handleWebhook(
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<PaymentWebhookEvent>;
}
