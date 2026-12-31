import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
<<<<<<< HEAD
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { validateEnvironment } from './config/env.validation';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  
  // Validate environment configuration before starting
  try {
    validateEnvironment();
  } catch (error) {
    logger.error('Failed to start: Invalid environment configuration');
    logger.error(error.message);
    process.exit(1);
  }
  
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);
  const frontendUrl = configService.get<string>('FRONTEND_URL', 'http://localhost:5173');

  // Enable CORS
  app.enableCors({
    origin: [frontendUrl, 'http://localhost:5173', 'http://localhost:3000'],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
    allowedHeaders: 'Content-Type, Accept, Authorization',
  });

  // Global prefix
  app.setGlobalPrefix('api');

  // API Versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Global validation pipe
=======

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
>>>>>>> origin/main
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
    .setTitle('Eco-Cart Grocery API')
    .setDescription(
      'REST interface contracts for all Eco-Cart Grocery components: Auth and User Management, Product Catalogue, Cart and Checkout, Order Management, Payment Adapter, Notification Service, and Report Management.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('Auth', 'Registration, login, refresh tokens, profile, and user administration')
    .addTag('Products', 'Product browsing, search, CRUD, and atomic stock operations')
    .addTag('Categories', 'Grocery category management')
    .addTag('Cart', 'Server-side cart management')
    .addTag('Checkout', 'Checkout order creation and payment initialization')
    .addTag('Payments', 'Hosted payment verification and webhooks')
    .addTag('Orders', 'Order creation, history, status changes, and status history')
    .addTag('Notifications', 'In-app and email order notifications')
    .addTag('Reports', 'Admin sales, product, payment, PDF, and Excel reports')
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
