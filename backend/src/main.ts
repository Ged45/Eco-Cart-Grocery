import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'x-user-id',
      'x-admin-id',
    ],
  });
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Eco-Cart API — Product Catalogue')
    .setDescription(
      'REST interface contract for Eco-Cart Grocery Product Catalogue (NestJS, Prisma 6, PostgreSQL/Neon, Redis cache, RabbitMQ events).',
    )
    .setVersion('1.0.0')
    .addTag('Products', 'Product browsing, search, CRUD, and atomic stock operations')
    .addTag('Categories', 'Grocery category management')
    .addTag('Cart', 'Server-side cart management')
    .addTag('Checkout', 'Checkout order creation and payment initialization')
    .addTag('Payments', 'Hosted payment verification and webhooks')
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configureApp(app);

  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
}

if (require.main === module) {
  bootstrap();
}
