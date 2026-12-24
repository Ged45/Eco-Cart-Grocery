import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { BrevoEmailService } from './brevo-email.service.js';

export interface OrderEventPayload {
  orderId: string;
  userId: string;
  userEmail: string;
  userFullName: string;
  orderStatus: string;
  totalCents: number;
  currency: string;
  items?: Array<{ productName: string; quantity: number; unitPriceCents: number }>;
}

const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'Pending Payment',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: BrevoEmailService,
  ) {}

  async handleOrderEvent(
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const p = payload as unknown as OrderEventPayload;
    switch (type) {
      case 'order.created':
        await this.notifyOrderCreated(p);
        break;
      case 'order.confirmed':
        await this.notifyOrderStatusChange(p, 'Your order has been confirmed');
        break;
      case 'order.processing':
        await this.notifyOrderStatusChange(p, 'Your order is being processed');
        break;
      case 'order.shipped':
        await this.notifyOrderShipped(p);
        break;
      case 'order.delivered':
        await this.notifyOrderStatusChange(
          p,
          'Your order has been delivered — enjoy!',
        );
        break;
      case 'order.cancelled':
        await this.notifyOrderCancelled(p);
        break;
      default:
        this.logger.warn(`Unhandled outbox event type: ${type}`);
    }
  }

  private formatCents(cents: number, currency = 'USD'): string {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }

  private shortId(orderId: string): string {
    return orderId.slice(-8).toUpperCase();
  }

  private async saveNotification(
    userId: string,
    eventId: string,
    message: string,
  ): Promise<void> {
    try {
      await this.prisma.notification.upsert({
        where: { userId_eventId: { userId, eventId } },
        update: {},
        create: { userId, eventId, message },
      });
    } catch (err) {
      this.logger.error('Failed to persist notification record', err);
    }
  }

  // ── event handlers ──────────────────────────────────────────────────────

  private async notifyOrderCreated(p: OrderEventPayload): Promise<void> {
    const message = `Order #${this.shortId(p.orderId)} placed — ${this.formatCents(p.totalCents, p.currency)}`;
    await this.saveNotification(p.userId, p.orderId, message);

    const itemRows = (p.items ?? [])
      .map(
        (i) =>
          `<tr>
            <td style="padding:4px 8px">${i.productName}</td>
            <td style="padding:4px 8px;text-align:center">${i.quantity}</td>
            <td style="padding:4px 8px;text-align:right">${this.formatCents(i.unitPriceCents, p.currency)}</td>
          </tr>`,
      )
      .join('');

    const tableHtml = itemRows
      ? `<table border="1" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:12px 0">
          <thead style="background:#f3f4f6">
            <tr>
              <th style="padding:6px 8px;text-align:left">Product</th>
              <th style="padding:6px 8px;text-align:center">Qty</th>
              <th style="padding:6px 8px;text-align:right">Unit Price</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>`
      : '';

    await this.email.sendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Order Received – #${this.shortId(p.orderId)}`,
      htmlContent: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#16a34a;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
          </div>
          <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
            <h3>Thank you for your order, ${p.userFullName}!</h3>
            <p>Your order <strong>#${this.shortId(p.orderId)}</strong> has been received and is awaiting payment confirmation.</p>
            ${tableHtml}
            <p style="font-size:16px"><strong>Total: ${this.formatCents(p.totalCents, p.currency)}</strong></p>
            <p style="color:#6b7280;font-size:13px">We will notify you once your payment is confirmed.</p>
          </div>
        </div>`,
    });
  }

  private async notifyOrderStatusChange(
    p: OrderEventPayload,
    message: string,
  ): Promise<void> {
    const eventId = `${p.orderId}-${p.orderStatus}`;
    const notifMsg = `${message} – Order #${this.shortId(p.orderId)}`;
    await this.saveNotification(p.userId, eventId, notifMsg);

    await this.email.sendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Order Update – #${this.shortId(p.orderId)}`,
      htmlContent: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#16a34a;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
          </div>
          <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
            <p>Hi <strong>${p.userFullName}</strong>,</p>
            <p>${message}.</p>
            <p>Order <strong>#${this.shortId(p.orderId)}</strong> — 
               Status: <strong>${STATUS_LABELS[p.orderStatus] ?? p.orderStatus}</strong></p>
            <p style="color:#6b7280;font-size:13px">Thank you for shopping with Eco-Cart.</p>
          </div>
        </div>`,
    });
  }

  private async notifyOrderShipped(p: OrderEventPayload): Promise<void> {
    const eventId = `${p.orderId}-SHIPPED`;
    const notifMsg = `Order #${this.shortId(p.orderId)} has been shipped and is on its way`;
    await this.saveNotification(p.userId, eventId, notifMsg);

    await this.email.sendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Your order is on its way – #${this.shortId(p.orderId)}`,
      htmlContent: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#16a34a;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
          </div>
          <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
            <h3>🚚 Your order has been shipped!</h3>
            <p>Hi <strong>${p.userFullName}</strong>,</p>
            <p>Order <strong>#${this.shortId(p.orderId)}</strong> is on its way to you.</p>
            <p>Total: <strong>${this.formatCents(p.totalCents, p.currency)}</strong></p>
            <p style="color:#6b7280;font-size:13px">Thank you for shopping with Eco-Cart.</p>
          </div>
        </div>`,
    });
  }

  private async notifyOrderCancelled(p: OrderEventPayload): Promise<void> {
    const eventId = `${p.orderId}-CANCELLED`;
    const notifMsg = `Order #${this.shortId(p.orderId)} has been cancelled`;
    await this.saveNotification(p.userId, eventId, notifMsg);

    await this.email.sendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Order Cancelled – #${this.shortId(p.orderId)}`,
      htmlContent: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#dc2626;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
          </div>
          <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
            <p>Hi <strong>${p.userFullName}</strong>,</p>
            <p>Your order <strong>#${this.shortId(p.orderId)}</strong> has been cancelled.</p>
            <p>If you believe this is an error or have questions, please contact our support team.</p>
            <p style="color:#6b7280;font-size:13px">Thank you for shopping with Eco-Cart.</p>
          </div>
        </div>`,
    });
  }

  // ── user-facing queries ──────────────────────────────────────────────────

  async getUserNotifications(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
    ]);
    return { notifications, total, page, limit };
  }

  async markAsRead(notificationId: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
  }
}
