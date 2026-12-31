import { Test } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';
import { BrevoEmailService } from './brevo-email.service';
import { PrismaService } from '../prisma/prisma.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let emailService: { sendEmail: jest.Mock };
  let prismaService: {
    notification: {
      upsert: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      updateMany: jest.Mock;
    };
  };

  beforeEach(async () => {
    emailService = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    prismaService = {
      notification: {
        upsert: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: BrevoEmailService, useValue: emailService },
        { provide: PrismaService, useValue: prismaService },
      ],
    }).compile();

    service = module.get(NotificationsService);
  });

  const basePayload = {
    orderId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeffff1234',
    userId: 'user-1',
    userEmail: 'test@example.com',
    userFullName: 'Test User',
    orderStatus: 'PENDING_PAYMENT',
    totalCents: 2500,
    currency: 'USD',
    items: [{ productName: 'Apple', quantity: 2, unitPriceCents: 100 }],
  };

  it('persists a notification and sends an email for order.created', async () => {
    await service.handleOrderEvent('order.created', basePayload);

    expect(prismaService.notification.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ userId: 'user-1' }),
      }),
    );
    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'test@example.com',
        subject: expect.stringContaining('Order Received'),
      }),
    );
  });

  it('tells the customer to click "Finish pending payment" for checkout.payment_pending', async () => {
    await service.handleOrderEvent('checkout.payment_pending', basePayload);

    expect(prismaService.notification.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          message: expect.stringContaining('Finish pending payment'),
        }),
      }),
    );
    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining('Complete payment'),
        htmlContent: expect.stringContaining('Finish pending payment'),
      }),
    );
  });

  it('links the checkout page from FRONTEND_URL in the pending-payment email', async () => {
    const previous = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://shop.example.test/';
    try {
      await service.handleOrderEvent('checkout.payment_pending', basePayload);

      expect(emailService.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          htmlContent: expect.stringContaining(
            'href="https://shop.example.test/checkout"',
          ),
        }),
      );
    } finally {
      if (previous === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = previous;
    }
  });

  it('sends a cancellation email for order.cancelled', async () => {
    await service.handleOrderEvent('order.cancelled', {
      ...basePayload,
      orderStatus: 'CANCELLED',
    });

    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining('Cancelled'),
      }),
    );
  });

  it('sends a shipping email for order.shipped', async () => {
    await service.handleOrderEvent('order.shipped', {
      ...basePayload,
      orderStatus: 'SHIPPED',
    });

    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining('on its way'),
      }),
    );
  });

  it('still records the notification when email delivery fails', async () => {
    emailService.sendEmail.mockRejectedValue(new Error('Brevo API error 401'));

    await expect(
      service.handleOrderEvent('order.created', basePayload),
    ).resolves.toBeUndefined();

    expect(prismaService.notification.upsert).toHaveBeenCalled();
  });

  it('does not send an email for unknown event types', async () => {
    await service.handleOrderEvent('order.unknown', basePayload);
    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it('returns paginated notifications for a user', async () => {
    prismaService.notification.findMany.mockResolvedValue([
      { id: 'n1', message: 'Test', readAt: null, createdAt: new Date() },
    ]);
    prismaService.notification.count.mockResolvedValue(1);

    const result = await service.getUserNotifications('user-1');
    expect(result.total).toBe(1);
    expect(result.notifications).toHaveLength(1);
  });
});
