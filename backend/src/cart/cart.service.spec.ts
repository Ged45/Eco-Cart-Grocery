import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CartService } from './cart.service';

const userId = 'c0c5d5ba-e965-46e7-9e7f-9f31d43bf44c';
const productId = 'd4a9c5e1-17e0-4b19-9eb3-2d543b2b1f3a';
const itemId = '06f170bb-b184-4f82-9a7e-9509f70a6572';

function cartWithItem(quantity: number) {
  return {
    id: 'cart-id',
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    items: [
      {
        id: itemId,
        quantity,
        product: {
          id: productId,
          name: 'Apples',
          slug: 'apples',
          unit: 'kg',
          imageUrl: null,
          priceCents: 125,
          stock: 5,
          isActive: true,
        },
      },
    ],
  };
}

describe('CartService', () => {
  it('rejects invalid quantities before accessing persistence', async () => {
    const prisma = {} as PrismaService;
    const service = new CartService(prisma);

    await expect(service.addItem(userId, productId, 0)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('returns typed line and cart totals using integer cents', async () => {
    const cart = cartWithItem(3);
    const prisma = {
      cart: { upsert: jest.fn().mockResolvedValue(cart) },
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await expect(service.getCart(userId)).resolves.toMatchObject({
      id: 'cart-id',
      totalItems: 3,
      subtotalCents: 375,
      items: [
        {
          id: itemId,
          productId,
          unitPriceCents: 125,
          quantity: 3,
          lineTotalCents: 375,
        },
      ],
    });
  });

  it('quotes current persisted prices and calculates line totals on the server', async () => {
    const prisma = {
      cart: { upsert: jest.fn().mockResolvedValue(cartWithItem(2)) },
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await expect(service.getQuote(userId)).resolves.toMatchObject({
      currency: 'USD',
      lines: [
        {
          itemId,
          productId,
          quantity: 2,
          unitPriceCents: 125,
          lineTotalCents: 250,
        },
      ],
      subtotalCents: 250,
      shippingCents: 599,
      taxCents: 20,
      totalCents: 869,
    });
  });

  it('increments an existing product line atomically and enforces stock', async () => {
    const transaction = {
      cart: {
        upsert: jest.fn().mockResolvedValue({ id: 'cart-id' }),
        update: jest.fn().mockResolvedValue({}),
      },
      product: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: productId, stock: 5, isActive: true }),
      },
      cartItem: {
        upsert: jest.fn().mockResolvedValue({ quantity: 5 }),
      },
    };
    const transactionMock = jest.fn(
      (work: (tx: typeof transaction) => Promise<unknown>) => work(transaction),
    );
    const prisma = {
      $transaction: transactionMock,
      cart: { upsert: jest.fn().mockResolvedValue(cartWithItem(5)) },
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await expect(service.addItem(userId, productId, 2)).resolves.toMatchObject({
      totalItems: 5,
      subtotalCents: 625,
    });

    expect(transaction.cartItem.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { cartId_productId: { cartId: 'cart-id', productId } },
        update: { quantity: { increment: 2 } },
      }),
    );
    expect(transactionMock).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
  });

  it('rejects a product that is inactive or out of stock', async () => {
    const transaction = {
      cart: { upsert: jest.fn().mockResolvedValue({ id: 'cart-id' }) },
      product: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: productId, stock: 0, isActive: true }),
      },
      cartItem: { upsert: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(
        (work: (tx: typeof transaction) => Promise<unknown>) =>
          work(transaction),
      ),
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await expect(service.addItem(userId, productId, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transaction.cartItem.upsert).not.toHaveBeenCalled();
  });

  it('sets an absolute quantity only on an item in the current user cart', async () => {
    const transaction = {
      cart: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cart-id' }),
        update: jest.fn().mockResolvedValue({}),
      },
      cartItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: itemId,
          product: { stock: 5, isActive: true },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (work: (tx: typeof transaction) => Promise<unknown>) =>
          work(transaction),
      ),
      cart: { upsert: jest.fn().mockResolvedValue(cartWithItem(3)) },
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await service.updateItem(userId, itemId, 3);

    expect(transaction.cartItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: itemId, cartId: 'cart-id' } }),
    );
    expect(transaction.cartItem.updateMany).toHaveBeenCalledWith({
      where: { id: itemId, cartId: 'cart-id' },
      data: { quantity: 3 },
    });
  });

  it('does not disclose or update another user cart item', async () => {
    const transaction = {
      cart: { findUnique: jest.fn().mockResolvedValue({ id: 'current-cart' }) },
      cartItem: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (work: (tx: typeof transaction) => Promise<unknown>) =>
          work(transaction),
      ),
    } as unknown as PrismaService;
    const service = new CartService(prisma);

    await expect(service.updateItem(userId, itemId, 2)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(transaction.cartItem.updateMany).not.toHaveBeenCalled();
  });
});
