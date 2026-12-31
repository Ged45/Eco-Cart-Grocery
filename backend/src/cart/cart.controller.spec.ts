import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthenticatedRequest } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';

describe('CartController auth integration', () => {
  let app: INestApplication;
  const userId = 'd4a9c5e1-17e0-4b19-9eb3-2d543b2b1f3a';
  const cartService = {
    getCart: jest.fn().mockResolvedValue({
      id: 'cart-id',
      items: [],
      totalItems: 0,
      subtotalCents: 0,
    }),
    addItem: jest.fn().mockResolvedValue({}),
  };
  const testOnlyJwtGuard = {
    canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
      request.user = { sub: userId };
      return true;
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CartController],
      providers: [{ provide: CartService, useValue: cartService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(testOnlyJwtGuard)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.clearAllMocks();
  });

  it('uses the authenticated subject supplied by a test-only guard mock', async () => {
    await request(app.getHttpServer() as App)
      .get('/cart')
      .expect(200)
      .expect({
        id: 'cart-id',
        items: [],
        totalItems: 0,
        subtotalCents: 0,
      });

    expect(cartService.getCart).toHaveBeenCalledWith(userId);
  });

  it('rejects client-supplied identity fields', async () => {
    await request(app.getHttpServer() as App)
      .post('/cart/items')
      .send({
        productId: 'd4a9c5e1-17e0-4b19-9eb3-2d543b2b1f3a',
        quantity: 2,
        userId: 'another-user',
      })
      .expect(400);

    expect(cartService.addItem).not.toHaveBeenCalled();
  });
});
