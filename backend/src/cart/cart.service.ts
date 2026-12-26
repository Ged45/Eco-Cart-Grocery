import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CartQuoteDto } from './cart-quote.dto';
import { createCartQuote } from './cart-pricing';
import { CartResponseDto } from './cart-response.dto';

const cartInclude = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          unit: true,
          imageUrl: true,
          priceCents: true,
          stock: true,
          isActive: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.CartInclude;

type CartWithItems = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

const MAX_SERIALIZABLE_RETRIES = 3;

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartResponseDto> {
    let cart: CartWithItems;
    try {
      cart = await this.prisma.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
        include: cartInclude,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        cart = await this.prisma.cart.findUniqueOrThrow({
          where: { userId },
          include: cartInclude,
        });
      } else {
        throw error;
      }
    }

    return this.toCartResponse(cart);
  }

  async getQuote(userId: string): Promise<CartQuoteDto> {
    const cart = await this.getCart(userId);

    return createCartQuote(
      cart.items.map((item) => ({
        itemId: item.id,
        productId: item.productId,
        name: item.name,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        lineTotalCents: item.lineTotalCents,
        available: item.available,
      })),
    );
  }

  async addItem(
    userId: string,
    productId: string,
    quantity: number,
  ): Promise<CartResponseDto> {
    this.assertQuantity(quantity);

    await this.runSerializableTransaction(async (transaction) => {
      let cart: { id: string };
      try {
        cart = await transaction.cart.upsert({
          where: { userId },
          create: { userId },
          update: {},
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          cart = await transaction.cart.findUniqueOrThrow({
            where: { userId },
            select: { id: true },
          });
        } else {
          throw error;
        }
      }
      const product = await transaction.product.findUnique({
        where: { id: productId },
        select: { id: true, stock: true, isActive: true },
      });

      if (!product) {
        throw new NotFoundException('Product is not available.');
      }

      if (!product.isActive) {
        throw new ConflictException('Product is no longer available.');
      }

      if (quantity > product.stock) {
        throw new ConflictException(
          'Requested quantity exceeds available stock.',
        );
      }

      const cartItem = await transaction.cartItem.upsert({
        where: {
          cartId_productId: { cartId: cart.id, productId },
        },
        create: { cartId: cart.id, productId, quantity },
        update: { quantity: { increment: quantity } },
        select: { quantity: true },
      });

      if (cartItem.quantity > product.stock) {
        throw new ConflictException(
          'Requested quantity exceeds available stock.',
        );
      }

      await transaction.cart.update({
        where: { id: cart.id },
        data: { updatedAt: new Date() },
      });
    });

    return this.getCart(userId);
  }

  async updateItem(
    userId: string,
    itemId: string,
    quantity: number,
  ): Promise<CartResponseDto> {
    this.assertQuantity(quantity);

    await this.runSerializableTransaction(async (transaction) => {
      const cart = await transaction.cart.findUnique({
        where: { userId },
        select: { id: true },
      });

      if (!cart) {
        throw new NotFoundException('Cart item was not found.');
      }

      const item = await transaction.cartItem.findFirst({
        where: { id: itemId, cartId: cart.id },
        include: { product: { select: { stock: true, isActive: true } } },
      });

      if (!item) {
        throw new NotFoundException('Cart item was not found.');
      }

      if (!item.product.isActive) {
        throw new ConflictException('Product is no longer available.');
      }

      if (quantity > item.product.stock) {
        throw new ConflictException(
          'Requested quantity exceeds available stock.',
        );
      }

      const result = await transaction.cartItem.updateMany({
        where: { id: item.id, cartId: cart.id },
        data: { quantity },
      });

      if (result.count !== 1) {
        throw new NotFoundException('Cart item was not found.');
      }

      await transaction.cart.update({
        where: { id: cart.id },
        data: { updatedAt: new Date() },
      });
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartResponseDto> {
    await this.runSerializableTransaction(async (transaction) => {
      const cart = await transaction.cart.findUnique({
        where: { userId },
        select: { id: true },
      });

      if (!cart) {
        throw new NotFoundException('Cart item was not found.');
      }

      const result = await transaction.cartItem.deleteMany({
        where: { id: itemId, cartId: cart.id },
      });

      if (result.count !== 1) {
        throw new NotFoundException('Cart item was not found.');
      }

      await transaction.cart.update({
        where: { id: cart.id },
        data: { updatedAt: new Date() },
      });
    });

    return this.getCart(userId);
  }

  private assertQuantity(quantity: number): void {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new BadRequestException('quantity must be a positive integer.');
    }
  }

  private async runSerializableTransaction<T>(
    work: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (
          attempt < MAX_SERIALIZABLE_RETRIES &&
          this.isSerializationConflict(error)
        ) {
          continue;
        }

        throw error;
      }
    }
  }

  private isSerializationConflict(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    );
  }

  private toCartResponse(cart: CartWithItems): CartResponseDto {
    const items = cart.items.map(({ id, product, quantity }) => ({
      id,
      productId: product.id,
      name: product.name,
      slug: product.slug,
      unit: product.unit,
      imageUrl: product.imageUrl,
      unitPriceCents: product.priceCents,
      quantity,
      lineTotalCents: product.priceCents * quantity,
      available: product.isActive && product.stock >= quantity,
    }));

    return {
      id: cart.id,
      items,
      totalItems: items.reduce((total, item) => total + item.quantity, 0),
      subtotalCents: items.reduce(
        (total, item) => total + item.lineTotalCents,
        0,
      ),
      updatedAt: cart.updatedAt,
    };
  }
}
