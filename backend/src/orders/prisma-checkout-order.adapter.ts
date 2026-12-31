import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { OrderStatus, PaymentStatus, Prisma, Role } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { calculateCartTotals } from '../cart/cart-pricing';
import { PrismaService } from '../prisma/prisma.service';
import {
  CheckoutOrderPort,
  CheckoutOrderRecord,
  CreatePendingCheckoutInput,
  OrderRecordWithRelations,
} from './checkout-order.port';

const orderInclude = {
  items: {
    select: {
      productId: true,
      productName: true,
      unit: true,
      unitPriceCents: true,
      quantity: true,
    },
  },
  payments: true,
} satisfies Prisma.OrderInclude;

const paymentInclude = {
  order: { include: orderInclude },
} satisfies Prisma.PaymentTransactionInclude;

type PaymentWithOrder = Prisma.PaymentTransactionGetPayload<{
  include: typeof paymentInclude;
}>;

const MAX_DATABASE_INTEGER = 2_147_483_647;
const RESERVATION_DURATION_MS = 15 * 60 * 1000;

@Injectable()
export class PrismaCheckoutOrderAdapter implements CheckoutOrderPort {
  constructor(private readonly prisma: PrismaService) {}

  async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<CheckoutOrderRecord | null> {
    const order = await this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: orderInclude,
    });
    return order ? this.toRecordWithUrl(order) : null;
  }

  async findPendingCheckout(
    userId: string,
  ): Promise<CheckoutOrderRecord | null> {
    const order = await this.prisma.order.findFirst({
      where: {
        userId,
        status: OrderStatus.PENDING_PAYMENT,
        stockReleasedAt: null,
      },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
    });
    return order ? this.toRecordWithUrl(order) : null;
  }

  async createPendingCheckout(
    input: CreatePendingCheckoutInput,
  ): Promise<CheckoutOrderRecord> {
    const uniqueKey = {
      userId_idempotencyKey: {
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
      },
    };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (transaction) => {
            const user = await transaction.user.findUnique({
              where: { id: input.userId },
              select: { role: true, isActive: true },
            });
            if (!user || !user.isActive || user.role !== Role.CUSTOMER) {
              throw new ForbiddenException(
                'Only active customer accounts can check out.',
              );
            }

            const existing = await transaction.order.findUnique({
              where: uniqueKey,
              include: orderInclude,
            });
            if (existing) {
              return this.toRecord(existing);
            }

            const cart = await transaction.cart.findUnique({
              where: { userId: input.userId },
              include: {
                items: {
                  include: {
                    product: {
                      select: {
                        id: true,
                        name: true,
                        unit: true,
                        priceCents: true,
                        stock: true,
                        isActive: true,
                      },
                    },
                  },
                },
              },
            });
            if (!cart || cart.items.length === 0) {
              throw new BadRequestException('Cannot check out an empty cart.');
            }

            await transaction.cart.update({
              where: { id: cart.id },
              data: { updatedAt: new Date() },
            });

            const activeOrder = await transaction.order.findFirst({
              where: {
                userId: input.userId,
                status: OrderStatus.PENDING_PAYMENT,
                stockReleasedAt: null,
              },
              select: { id: true },
            });
            if (activeOrder) {
              throw new ConflictException(
                'A checkout is already awaiting payment for this account.',
              );
            }

            const orderItems: Array<{
              productId: string;
              productName: string;
              unit: string;
              unitPriceCents: number;
              quantity: number;
            }> = [];
            let subtotalCents = 0;

            for (const item of cart.items) {
              if (!item.product.isActive) {
                throw new ConflictException(
                  `Product "${item.product.name}" is no longer available.`,
                );
              }
              if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
                throw new ConflictException(
                  'The cart contains an invalid quantity.',
                );
              }
              if (
                !Number.isSafeInteger(item.product.priceCents) ||
                item.product.priceCents < 0
              ) {
                throw new ConflictException(
                  'The catalogue contains an invalid product price.',
                );
              }

              const reservation = await transaction.product.updateMany({
                where: {
                  id: item.product.id,
                  isActive: true,
                  stock: { gte: item.quantity },
                },
                data: { stock: { decrement: item.quantity } },
              });
              if (reservation.count !== 1) {
                throw new ConflictException(
                  `Insufficient stock for "${item.product.name}".`,
                );
              }

              const lineTotalCents = item.product.priceCents * item.quantity;
              if (!Number.isSafeInteger(lineTotalCents)) {
                throw new ConflictException(
                  'The cart total exceeds the supported amount.',
                );
              }
              subtotalCents += lineTotalCents;
              if (subtotalCents > MAX_DATABASE_INTEGER) {
                throw new ConflictException(
                  'The cart total exceeds the supported amount.',
                );
              }
              orderItems.push({
                productId: item.product.id,
                productName: item.product.name,
                unit: item.product.unit,
                unitPriceCents: item.product.priceCents,
                quantity: item.quantity,
              });
            }

            const totals = calculateCartTotals(subtotalCents);
            if (totals.totalCents < 100) {
              throw new BadRequestException(
                'Chapa requires an order total of at least 100 cents.',
              );
            }
            if (totals.totalCents > MAX_DATABASE_INTEGER) {
              throw new ConflictException(
                'The cart total exceeds the supported amount.',
              );
            }

            const now = new Date();
            const requestHash = input.requestHash;
            const order = await transaction.order.create({
              data: {
                userId: input.userId,
                status: OrderStatus.PENDING_PAYMENT,
                currency: input.currency,
                subtotalCents,
                shippingCents: totals.shippingCents,
                taxCents: totals.taxCents,
                totalCents: totals.totalCents,
                shippingAddress: {
                  fullName: input.shippingAddress.fullName,
                  email: input.shippingAddress.email,
                  phone: input.shippingAddress.phone,
                  address: input.shippingAddress.address,
                  city: input.shippingAddress.city,
                  region: input.shippingAddress.region,
                  postalCode: input.shippingAddress.postalCode,
                  country: input.shippingAddress.country,
                },
                idempotencyKey: input.idempotencyKey,
                requestHash,
                reservationExpiresAt: new Date(
                  now.getTime() + RESERVATION_DURATION_MS,
                ),
                items: { create: orderItems },
              },
              include: orderInclude,
            });

            const attemptKey = createHash('sha256')
              .update(`${input.userId}:${input.idempotencyKey}`)
              .digest('hex');
            const merchantReference = `EC${randomBytes(9).toString('hex')}`;
            const payment = await transaction.paymentTransaction.create({
              data: {
                orderId: order.id,
                attemptKey,
                provider: input.provider,
                providerRef: merchantReference,
                amountCents: totals.totalCents,
                currency: input.currency,
              },
            });

            await transaction.outboxEvent.create({
              data: {
                type: 'checkout.payment_pending',
                payload: {
                  orderId: order.id,
                  paymentId: payment.id,
                  userId: input.userId,
                  provider: input.provider,
                  amountCents: totals.totalCents,
                  currency: input.currency,
                },
              },
            });

            await this.recordHistory(transaction, {
              orderId: order.id,
              fromStatus: null,
              toStatus: OrderStatus.PENDING_PAYMENT,
              changedBy: input.userId,
              note: 'Checkout created; awaiting payment',
            });

            return this.toRecord({ ...order, payments: [payment] });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (this.isSerializationError(error) && attempt < 2) {
          continue;
        }

        if (this.isUniqueConstraintError(error)) {
          const concurrent = await this.prisma.order.findUnique({
            where: uniqueKey,
            include: orderInclude,
          });
          if (concurrent) {
            return this.toRecord(concurrent);
          }
        }
        throw error;
      }
    }

    throw new ConflictException('Checkout could not be completed. Retry once.');
  }

  async saveCheckoutUrl(
    orderId: string,
    paymentId: string,
    checkoutUrl: string,
  ): Promise<string> {
    return this.prisma.$transaction(async (transaction) => {
      const lockedPayment = await transaction.paymentTransaction.updateMany({
        where: { id: paymentId, orderId },
        data: { updatedAt: new Date() },
      });
      if (lockedPayment.count !== 1) {
        throw new ConflictException(
          'Payment attempt changed before checkout initialization completed.',
        );
      }

      const event = await transaction.outboxEvent.findFirst({
        where: {
          type: 'checkout.payment_initialized',
          payload: { path: ['paymentId'], equals: paymentId },
        },
        select: { payload: true },
      });
      if (event) {
        const existingUrl = this.readCheckoutUrl(event.payload);
        if (!existingUrl) {
          throw new ConflictException(
            'Stored payment initialization is incomplete.',
          );
        }
        return existingUrl;
      }

      await transaction.outboxEvent.create({
        data: {
          type: 'checkout.payment_initialized',
          payload: { orderId, paymentId, checkoutUrl },
        },
      });
      return checkoutUrl;
    });
  }

  async findPaymentForUser(
    userId: string,
    merchantReference: string,
  ): Promise<CheckoutOrderRecord | null> {
    const payment = await this.prisma.paymentTransaction.findFirst({
      where: {
        providerRef: merchantReference,
        order: { userId },
      },
      include: paymentInclude,
    });
    return payment ? this.toRecord(payment.order, payment) : null;
  }

  async findPaymentByReference(
    merchantReference: string,
  ): Promise<CheckoutOrderRecord | null> {
    const payment = await this.prisma.paymentTransaction.findUnique({
      where: { providerRef: merchantReference },
      include: paymentInclude,
    });
    return payment ? this.toRecord(payment.order, payment) : null;
  }

  async findExpiredPayments(
    now: Date,
    userId?: string,
    afterPaymentId?: string,
  ): Promise<CheckoutOrderRecord[]> {
    const payments = await this.prisma.paymentTransaction.findMany({
      where: {
        status: PaymentStatus.PENDING,
        order: {
          ...(userId ? { userId } : {}),
          status: OrderStatus.PENDING_PAYMENT,
          stockReleasedAt: null,
          reservationExpiresAt: { lte: now },
        },
      },
      include: paymentInclude,
      ...(afterPaymentId ? { cursor: { id: afterPaymentId }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
    });

    return payments.map((payment) => this.toRecord(payment.order, payment));
  }

  async applyPaymentResolution(
    paymentId: string,
    resolution: 'PENDING' | 'SUCCEEDED' | 'FAILED',
  ): Promise<CheckoutOrderRecord> {
    return this.prisma.$transaction(
      async (transaction) => {
        const payment = await transaction.paymentTransaction.findUnique({
          where: { id: paymentId },
          include: paymentInclude,
        });
        if (!payment) {
          throw new ConflictException('Payment attempt no longer exists.');
        }
        if (
          payment.status !== PaymentStatus.PENDING ||
          payment.order.status !== OrderStatus.PENDING_PAYMENT
        ) {
          return this.toRecord(payment.order, payment);
        }
        if (resolution === 'PENDING') {
          return this.toRecord(payment.order, payment);
        }

        const now = new Date();
        const nextOrderStatus =
          resolution === 'SUCCEEDED'
            ? OrderStatus.CONFIRMED
            : OrderStatus.CANCELLED;
        const changed = await transaction.order.updateMany({
          where: {
            id: payment.orderId,
            status: OrderStatus.PENDING_PAYMENT,
            stockReleasedAt: null,
          },
          data: {
            status: nextOrderStatus,
            ...(resolution === 'FAILED' ? { stockReleasedAt: now } : {}),
          },
        });
        if (changed.count !== 1) {
          return this.requirePaymentRecord(transaction, paymentId);
        }

        const paymentChanged = await transaction.paymentTransaction.updateMany({
          where: { id: paymentId, status: PaymentStatus.PENDING },
          data: {
            status:
              resolution === 'SUCCEEDED'
                ? PaymentStatus.SUCCEEDED
                : PaymentStatus.FAILED,
          },
        });
        if (paymentChanged.count !== 1) {
          throw new ConflictException(
            'Payment state changed while applying verification.',
          );
        }

        if (resolution === 'SUCCEEDED') {
          await this.removePurchasedCartItems(transaction, payment);
        } else {
          await this.restoreReservedStock(transaction, payment);
        }

        await transaction.outboxEvent.create({
          data: {
            type:
              resolution === 'SUCCEEDED'
                ? 'order.payment_succeeded'
                : 'order.payment_failed',
            payload: {
              orderId: payment.orderId,
              paymentId,
              status: nextOrderStatus,
            },
          },
        });

        await this.recordHistory(transaction, {
          orderId: payment.orderId,
          fromStatus: OrderStatus.PENDING_PAYMENT,
          toStatus: nextOrderStatus,
          changedBy: 'payment-verification',
          note: `Payment ${resolution.toLowerCase()}`,
        });

        return this.requirePaymentRecord(transaction, paymentId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async expirePaymentAfterCancellation(
    paymentId: string,
  ): Promise<CheckoutOrderRecord> {
    return this.prisma.$transaction(
      async (transaction) => {
        const payment = await transaction.paymentTransaction.findUnique({
          where: { id: paymentId },
          include: paymentInclude,
        });
        if (!payment) {
          throw new ConflictException('Payment attempt no longer exists.');
        }

        await this.releaseReservation(
          transaction,
          payment,
          OrderStatus.EXPIRED,
          new Date(),
        );
        return this.requirePaymentRecord(transaction, paymentId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async releaseReservation(
    transaction: Prisma.TransactionClient,
    payment: PaymentWithOrder,
    status: 'CANCELLED' | 'EXPIRED',
    now: Date,
  ): Promise<void> {
    const changed = await transaction.order.updateMany({
      where: {
        id: payment.orderId,
        status: OrderStatus.PENDING_PAYMENT,
        stockReleasedAt: null,
        ...(status === OrderStatus.EXPIRED
          ? { reservationExpiresAt: { lte: now } }
          : {}),
      },
      data: { status, stockReleasedAt: now },
    });
    if (changed.count !== 1) {
      return;
    }

    const paymentChanged = await transaction.paymentTransaction.updateMany({
      where: { id: payment.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.FAILED },
    });
    if (paymentChanged.count !== 1) {
      throw new ConflictException(
        'Payment state changed while releasing inventory.',
      );
    }

    await this.restoreReservedStock(transaction, payment);
    await transaction.outboxEvent.create({
      data: {
        type:
          status === OrderStatus.EXPIRED
            ? 'order.payment_expired'
            : 'order.payment_failed',
        payload: {
          orderId: payment.orderId,
          paymentId: payment.id,
          status,
        },
      },
    });

    await this.recordHistory(transaction, {
      orderId: payment.orderId,
      fromStatus: OrderStatus.PENDING_PAYMENT,
      toStatus: status,
      changedBy: 'payment-expiry',
      note: status === OrderStatus.EXPIRED ? 'Reservation expired' : 'Payment failed',
    });
  }

  private async recordHistory(
    transaction: Prisma.TransactionClient,
    data: {
      orderId: string;
      fromStatus: OrderStatus | null;
      toStatus: OrderStatus;
      changedBy: string;
      note: string;
    },
  ): Promise<void> {
    const delegate = (
      transaction as unknown as {
        orderStatusHistory?: {
          create: (args: { data: typeof data }) => Promise<unknown>;
        };
      }
    ).orderStatusHistory;
    await delegate?.create({ data });
  }

  private async restoreReservedStock(
    transaction: Prisma.TransactionClient,
    payment: PaymentWithOrder,
  ): Promise<void> {
    for (const item of payment.order.items) {
      await transaction.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }
  }

  private async removePurchasedCartItems(
    transaction: Prisma.TransactionClient,
    payment: PaymentWithOrder,
  ): Promise<void> {
    const cart = await transaction.cart.findUnique({
      where: { userId: payment.order.userId },
      select: { id: true },
    });
    if (!cart) {
      return;
    }

    for (const purchased of payment.order.items) {
      const updated = await transaction.cartItem.updateMany({
        where: {
          cartId: cart.id,
          productId: purchased.productId,
          quantity: { gt: purchased.quantity },
          createdAt: { lte: payment.order.createdAt },
          updatedAt: { lte: payment.order.createdAt },
        },
        data: { quantity: { decrement: purchased.quantity } },
      });
      if (updated.count === 0) {
        await transaction.cartItem.deleteMany({
          where: {
            cartId: cart.id,
            productId: purchased.productId,
            quantity: { lte: purchased.quantity },
            createdAt: { lte: payment.order.createdAt },
            updatedAt: { lte: payment.order.createdAt },
          },
        });
      }
    }
  }

  private async requirePaymentRecord(
    transaction: Prisma.TransactionClient,
    paymentId: string,
  ): Promise<CheckoutOrderRecord> {
    const payment = await transaction.paymentTransaction.findUnique({
      where: { id: paymentId },
      include: paymentInclude,
    });
    if (!payment) {
      throw new ConflictException('Payment attempt no longer exists.');
    }
    return this.toRecord(payment.order, payment);
  }

  private async toRecordWithUrl(
    order: OrderRecordWithRelations,
  ): Promise<CheckoutOrderRecord> {
    const record = this.toRecord(order);
    const event = await this.prisma.outboxEvent.findFirst({
      where: {
        type: 'checkout.payment_initialized',
        payload: { path: ['paymentId'], equals: record.payment.id },
      },
      select: { payload: true },
    });
    return {
      ...record,
      checkoutUrl: event ? this.readCheckoutUrl(event.payload) : null,
    };
  }

  private toRecord(
    order: OrderRecordWithRelations | PaymentWithOrder['order'],
    payment = order.payments[0],
  ): CheckoutOrderRecord {
    if (!payment) {
      throw new ConflictException('Order has no associated payment attempt.');
    }
    return {
      order,
      payment,
      checkoutUrl: null,
    };
  }

  private readCheckoutUrl(payload: Prisma.JsonValue): string | null {
    if (
      typeof payload === 'object' &&
      payload !== null &&
      !Array.isArray(payload) &&
      'checkoutUrl' in payload &&
      typeof payload.checkoutUrl === 'string'
    ) {
      return payload.checkoutUrl;
    }
    return null;
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private isSerializationError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    );
  }
}
