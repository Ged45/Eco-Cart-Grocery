import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';

jest.mock('@nestjs/config', () => ({
  ConfigModule: {
    forRoot: () => ({ module: class MockConfigModule {} }),
  },
}));

import { AppModule } from '../app.module';
import { buildOpenApiDocument, configureApp } from '../main';
import { MessagingService } from '../messaging/messaging.service';
import { PrismaService } from '../prisma/prisma.service';

describe('Product Catalogue Interface Contracts', () => {
  it('exposes all required OpenAPI REST paths under /api/v1', async () => {
    process.env.REDIS_ENABLED = 'false';
    process.env.RABBITMQ_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: async () => undefined,
        $disconnect: async () => undefined,
      })
      .compile();

    const app = moduleRef.createNestApplication();
    configureApp(app);

    const liveDoc = buildOpenApiDocument(app);

    const requiredPaths = [
      '/api/v1/products',
      '/api/v1/products/{idOrSlug}',
      '/api/v1/products/{id}',
      '/api/v1/products/{id}/stock',
      '/api/v1/products/{id}/stock/reserve',
      '/api/v1/products/{id}/stock/release',
      '/api/v1/categories',
      '/api/v1/categories/{id}',
      '/api/v1/health',
    ];

    for (const path of requiredPaths) {
      expect(liveDoc.paths[path]).toBeDefined();
    }

    await app.close();
  });

  it('AsyncAPI contract matches RabbitMQ event envelope structure', () => {
    process.env.RABBITMQ_ENABLED = 'false';
    const messaging = new MessagingService();

    const asyncApiRaw = readFileSync(
      resolve(__dirname, '../../../contracts/asyncapi.yaml'),
      'utf8',
    );

    const channels = [
      'product.created',
      'product.updated',
      'product.deleted',
      'product.stock.updated',
      'product.stock.low',
    ] as const;

    for (const channel of channels) {
      expect(asyncApiRaw).toContain(`${channel}:`);
    }

    const envelope = messaging.buildEnvelope('product.stock.low', {
      productId: '22222222-2222-4222-8222-222222222222',
      slug: 'organic-bananas',
      name: 'Organic Bananas',
      stock: 2,
      threshold: 5,
    });

    expect(envelope).toMatchObject({
      eventType: 'product.stock.low',
      producer: 'product-catalogue-module',
      version: 1,
    });
  });
});
