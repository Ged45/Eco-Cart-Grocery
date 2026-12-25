import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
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
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
}

if (require.main === module) {
  bootstrap();
}
