import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoEmailService } from './brevo-email.service';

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

export interface UserRegisteredPayload {
  userId: string;
  email: string;
  fullName: string;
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

const STATUS_MESSAGES: Record<string, string> = {
  CONFIRMED: 'Your payment was confirmed',
  PROCESSING: 'Your order is being processed',
  SHIPPED: 'Your order has been shipped and is on its way',
  DELIVERED: 'Your order has been delivered — enjoy!',
  CANCELLED: 'Your order has been cancelled',
  EXPIRED: 'Your order reservation expired',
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
    switch (type) {
      case 'user.registered':
        await this.notifyUserRegistered(payload as unknown as UserRegisteredPayload);
        return;
      case 'order.created':
      case 'order.confirmed':
      case 'order.status_changed':
      case 'order.processing':
      case 'order.shipped':
      case 'order.delivered':
      case 'order.cancelled':
      case 'order.payment_succeeded':
      case 'order.payment_failed':
      case 'order.payment_expired':
      case 'checkout.payment_pending':
        break;
      default:
        this.logger.debug(`Ignored event type for notifications: ${type}`);
        return;
    }

    const enriched = await this.enrichOrderPayload(type, payload);
    if (!enriched) return;

    if (type === 'order.created') {
      await this.notifyOrderCreated(enriched);
      return;
    }

    if (type === 'checkout.payment_pending') {
      await this.notifyPaymentPending(enriched);
      return;
    }

    if (type === 'order.payment_failed') {
      await this.notifyPaymentFailed(enriched);
      return;
    }

    if (type === 'order.payment_expired') {
      await this.notifyStatus(enriched, 'EXPIRED');
      return;
    }

    const status =
      type === 'order.payment_succeeded' || type === 'order.confirmed'
        ? 'CONFIRMED'
        : type === 'order.processing'
          ? 'PROCESSING'
          : type === 'order.shipped'
            ? 'SHIPPED'
            : type === 'order.delivered'
              ? 'DELIVERED'
              : type === 'order.cancelled'
                ? 'CANCELLED'
                : typeof payload.to === 'string'
                  ? payload.to
                  : typeof payload.status === 'string'
                    ? payload.status
                    : enriched.orderStatus;

    await this.notifyStatus(enriched, status);
  }

  async getUserNotifications(userId: string, page = 1, limit = 20) {
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit =
      Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 20;
    const skip = (safePage - 1) * safeLimit;
    const [notifications, total, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeLimit,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      notifications,
      total,
      unread,
      page: safePage,
      limit: safeLimit,
    };
  }

  async markAsRead(notificationId: string, userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Notification was not found.');
    }
    return result;
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async getAllNotifications(page = 1, limit = 50) {
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit =
      Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 50;
    const skip = (safePage - 1) * safeLimit;
    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        include: { user: { select: { id: true, email: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeLimit,
      }),
      this.prisma.notification.count(),
    ]);
    return { notifications, total, page: safePage, limit: safeLimit };
  }

  async retryEmail(notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
      include: { user: { select: { email: true, fullName: true } } },
    });
    if (!notification) {
      throw new NotFoundException('Notification was not found.');
    }
    await this.email.sendEmail({
      to: notification.user.email,
      toName: notification.user.fullName,
      subject: 'Eco-Cart Grocery notification',
      htmlContent: this.wrapHtml(
        `<h3>Hello ${this.escapeHtml(notification.user.fullName)}</h3><p>${this.escapeHtml(notification.message)}</p>`,
      ),
    });
    return { sent: true, id: notification.id };
  }

  // ── internal helpers ────────────────────────────────────────────────────

  private async enrichOrderPayload(
    type: string,
    raw: Record<string, unknown>,
  ): Promise<OrderEventPayload | null> {
    const existing = raw as unknown as Partial<OrderEventPayload>;
    if (
      existing.orderId &&
      existing.userEmail &&
      existing.userFullName &&
      typeof existing.totalCents === 'number' &&
      existing.currency
    ) {
      return {
        ...(existing as OrderEventPayload),
        orderStatus:
          existing.orderStatus ??
          (typeof raw.to === 'string'
            ? raw.to
            : typeof raw.status === 'string'
              ? raw.status
              : 'PENDING_PAYMENT'),
      };
    }

    const orderId =
      typeof raw.orderId === 'string' ? raw.orderId : undefined;
    if (!orderId) return null;

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
        items: true,
      },
    });
    if (!order) {
      this.logger.warn(`Order ${orderId} not found for ${type} notification.`);
      return null;
    }

    let status = order.status as string;
    if (typeof raw.to === 'string') status = raw.to;
    else if (typeof raw.status === 'string') status = raw.status;
    else if (type === 'order.confirmed' || type === 'order.payment_succeeded')
      status = 'CONFIRMED';
    else if (type === 'order.payment_failed' || type === 'order.cancelled')
      status = 'CANCELLED';
    else if (type === 'order.payment_expired') status = 'EXPIRED';

    return {
      orderId: order.id,
      userId: order.userId,
      userEmail: order.user.email,
      userFullName: order.user.fullName,
      orderStatus: status,
      totalCents: order.totalCents,
      currency: order.currency,
      items: order.items.map((item) => ({
        productName: item.productName,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
      })),
    };
  }

  private async notifyUserRegistered(p: UserRegisteredPayload): Promise<void> {
    if (!p?.userId || !p?.email) return;
    const eventId = `welcome-${p.userId}`;
    const message = `Welcome to Eco-Cart Grocery, ${p.fullName || 'friend'}!`;
    await this.saveNotification(p.userId, eventId, message);
    await this.trySendEmail({
      to: p.email,
      toName: p.fullName || 'Customer',
      subject: 'Welcome to Eco-Cart Grocery',
      htmlContent: this.wrapHtml(
        `<h3>Welcome to Eco-Cart Grocery, ${this.escapeHtml(p.fullName || 'friend')}!</h3>
         <p>Your account is ready. Browse fresh products, fill your cart, and check out securely.</p>`,
      ),
    });
  }

  private async notifyOrderCreated(p: OrderEventPayload): Promise<void> {
    const message = `Order #${this.shortId(p.orderId)} placed — ${this.formatCents(p.totalCents, p.currency)}`;
    await this.saveNotification(p.userId, p.orderId, message);

    const itemRows = (p.items ?? [])
      .map(
        (i) =>
          `<tr>
            <td style="padding:4px 8px">${this.escapeHtml(i.productName)}</td>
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

    await this.trySendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Order Received – #${this.shortId(p.orderId)}`,
      htmlContent: this.wrapHtml(`
        <h3>Thank you for your order, ${this.escapeHtml(p.userFullName)}!</h3>
        <p>Your order <strong>#${this.shortId(p.orderId)}</strong> has been received.</p>
        ${tableHtml}
        <p style="font-size:16px"><strong>Total: ${this.formatCents(p.totalCents, p.currency)}</strong></p>
        <p style="color:#6b7280;font-size:13px">We will notify you as soon as its status changes.</p>`),
    });
  }

  private async notifyPaymentPending(p: OrderEventPayload): Promise<void> {
    const message = `Payment for order #${this.shortId(p.orderId)} is pending — ${this.formatCents(p.totalCents, p.currency)}. Open the Checkout page and click "Finish pending payment".`;
    const checkoutUrl = `${(process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(/\/+$/, '')}/checkout`;
    await this.saveNotification(p.userId, `${p.orderId}-PAYMENT_PENDING`, message);
    await this.trySendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Complete payment for order #${this.shortId(p.orderId)}`,
      htmlContent: this.wrapHtml(`
        <p>Hi <strong>${this.escapeHtml(p.userFullName)}</strong>,</p>
        <p>Your order <strong>#${this.shortId(p.orderId)}</strong> is waiting for payment of
        <strong>${this.formatCents(p.totalCents, p.currency)}</strong>.</p>
        <p>To complete payment, open the <strong>Checkout</strong> page and click
        <strong>"Finish pending payment"</strong>.</p>
        <p><a href="${this.escapeHtml(checkoutUrl)}" style="display:inline-block;background:#16a34a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Go to Checkout</a></p>
        <p style="color:#6b7280;font-size:13px">Or copy this link: ${this.escapeHtml(checkoutUrl)}</p>
        <p style="color:#6b7280;font-size:13px">This is a sandbox payment. No real money is charged.</p>`),
    });
  }

  private async notifyPaymentFailed(p: OrderEventPayload): Promise<void> {
    const eventId = `${p.orderId}-PAYMENT_FAILED`;
    const message = `Payment for order #${this.shortId(p.orderId)} failed. The order is not confirmed.`;
    await this.saveNotification(p.userId, eventId, message);
    await this.trySendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject: `Payment failed – #${this.shortId(p.orderId)}`,
      htmlContent: this.wrapHtml(`
        <p>Hi <strong>${this.escapeHtml(p.userFullName)}</strong>,</p>
        <p>Your payment for order <strong>#${this.shortId(p.orderId)}</strong> did not complete.</p>
        <p>You can return to your cart and try again.</p>`),
    });
  }

  private async notifyStatus(
    p: OrderEventPayload,
    status: string,
  ): Promise<void> {
    const normalized = status.toUpperCase();
    const message = STATUS_MESSAGES[normalized] ?? `Order status is now ${STATUS_LABELS[normalized] ?? normalized}`;
    const eventId = `${p.orderId}-${normalized}`;
    const notifMsg = `${message} – Order #${this.shortId(p.orderId)}`;
    await this.saveNotification(p.userId, eventId, notifMsg);

    const accent = normalized === 'CANCELLED' || normalized === 'EXPIRED' ? '#dc2626' : '#16a34a';
    const subject =
      normalized === 'SHIPPED'
        ? `Your order is on its way – #${this.shortId(p.orderId)}`
        : normalized === 'CANCELLED' || normalized === 'EXPIRED'
          ? `Order Cancelled – #${this.shortId(p.orderId)}`
          : `Order Update – #${this.shortId(p.orderId)}`;
    await this.trySendEmail({
      to: p.userEmail,
      toName: p.userFullName,
      subject,
      htmlContent: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:${accent};color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
            <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
          </div>
          <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
            <p>Hi <strong>${this.escapeHtml(p.userFullName)}</strong>,</p>
            <p>${this.escapeHtml(message)}.</p>
            <p>Order <strong>#${this.shortId(p.orderId)}</strong> —
               Status: <strong>${STATUS_LABELS[normalized] ?? normalized}</strong></p>
            <p style="color:#6b7280;font-size:13px">Thank you for shopping with Eco-Cart.</p>
          </div>
        </div>`,
    });
  }

  private wrapHtml(body: string): string {
    return `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:#16a34a;color:#fff;padding:20px 24px;border-radius:8px 8px 0 0">
          <h2 style="margin:0">🌿 Eco-Cart Grocery</h2>
        </div>
        <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
          ${body}
        </div>
      </div>`;
  }

  private escapeHtml(value: string): string {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private formatCents(cents: number, currency = 'USD'): string {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }

  private shortId(orderId: string): string {
    return orderId.slice(-8).toUpperCase();
  }

  /**
   * Email delivery is best-effort. A provider failure must not fail the outbox
   * event, because the in-app notification is already stored.
   */
  private async trySendEmail(payload: {
    to: string;
    toName: string;
    subject: string;
    htmlContent: string;
  }): Promise<void> {
    try {
      await this.email.sendEmail(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Email delivery failed (non-fatal): ${message}`);
    }
  }

  private async saveNotification(
    userId: string,
    eventId: string,
    message: string,
  ): Promise<void> {
    await this.prisma.notification.upsert({
      where: { userId_eventId: { userId, eventId } },
      update: {},
      create: { userId, eventId, message },
    });
  }
}
