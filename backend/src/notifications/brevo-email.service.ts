import { Injectable, Logger } from '@nestjs/common';

export interface EmailPayload {
  to: string;
  toName: string;
  subject: string;
  htmlContent: string;
}

@Injectable()
export class BrevoEmailService {
  private readonly logger = new Logger(BrevoEmailService.name);
  private readonly apiKey: string;
  private readonly senderEmail: string;
  private readonly senderName = 'Eco-Cart Grocery';

  constructor() {
    this.apiKey = process.env.BREVO_API_KEY ?? '';
    this.senderEmail = process.env.BREVO_SENDER_EMAIL ?? '';
  }

  async sendEmail(payload: EmailPayload): Promise<void> {
    if (!this.apiKey || !this.senderEmail) {
      this.logger.warn(
        `[MOCK EMAIL] To: ${payload.to} | Subject: ${payload.subject}`,
      );
      return;
    }

    let response: Response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: this.senderName, email: this.senderEmail },
          to: [{ email: payload.to, name: payload.toName }],
          subject: payload.subject,
          htmlContent: payload.htmlContent,
        }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Brevo send failed: ${message}`);
      throw new Error(`Email provider unreachable: ${message}`);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.error(`Brevo API error ${response.status}: ${text}`);
      throw new Error(`Brevo API error ${response.status}`);
    }

    this.logger.log(`Email sent to ${payload.to}: ${payload.subject}`);
  }
}
