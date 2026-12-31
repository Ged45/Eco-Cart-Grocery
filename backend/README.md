<<<<<<< HEAD
# Eco-Cart Grocery - Backend API

NestJS-based RESTful API for Eco-Cart Grocery application with authentication and user management.

## 🚀 Tech Stack

- **Framework:** NestJS
- **Language:** TypeScript
- **Database:** PostgreSQL
- **ORM:** Prisma 5.22.0
- **Authentication:** JWT + Passport
- **Validation:** class-validator + class-transformer
- **Testing:** Jest + Supertest

## 📋 Prerequisites

- Node.js (v18+ recommended)
- PostgreSQL (v14+ recommended)
- npm or yarn

## 🛠️ Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Update .env with your PostgreSQL credentials
```

## 🔧 Configuration

Configure the following environment variables in `.env`:

```env
# Database Configuration
DATABASE_URL="postgresql://username:password@localhost:5432/ecocart_db?schema=public"

# JWT Configuration
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
JWT_EXPIRES_IN="24h"

# Application Configuration
PORT=3000
NODE_ENV="development"

# CORS Configuration
FRONTEND_URL="http://localhost:5173"

# Admin Seed Configuration (for initial setup only)
ADMIN_EMAIL="admin@ecocart.com"
ADMIN_PASSWORD="AdminSecure123!"
ADMIN_FULL_NAME="System Administrator"

# Bcrypt Configuration
BCRYPT_ROUNDS=10
```

**Important Configuration Notes:**

- `JWT_SECRET`: Use a strong, randomly generated secret in production (see "How to Generate a Secure JWT Secret" section)
- `JWT_EXPIRES_IN`: Supports formats like `15m`, `1h`, `24h`, `7d`
- `BCRYPT_ROUNDS`: Higher = more secure but slower (10-12 recommended)
- Never commit real secrets to version control

## 📦 Database Setup

### Quick Setup (Automated - Windows):

```bash
# One command to set up everything
npm run db:setup
```

This script will:
- Check PostgreSQL service
- Validate Prisma schema
- Generate Prisma client
- Run migrations
- Seed admin user
- Verify connection

### Manual Setup:

```bash
# 1. Ensure PostgreSQL is running
Get-Service postgresql*

# 2. Generate Prisma client
npm run prisma:generate

# 3. Create and run migrations
npm run prisma:migrate
# When prompted, enter migration name: init_auth_user_management

# 4. Seed database (creates admin account)
npm run prisma:seed

# 5. Verify connection
npm run db:verify

# 6. Open Prisma Studio (optional)
npm run prisma:studio
```

### First Time PostgreSQL Setup:

If PostgreSQL is not installed, see **[POSTGRESQL_SETUP.md](./POSTGRESQL_SETUP.md)** for detailed installation instructions.

## 🔑 API Endpoints

### Authentication

#### Register New User
```
POST /api/v1/auth/register
```

Creates a new customer account.

**Request Body:**
```json
{
  "fullName": "John Doe",
  "email": "john@example.com",
  "password": "SecurePassword123!"
}
```

**Success Response (201):**
```json
{
  "statusCode": 201,
  "message": "User registered successfully",
  "data": {
    "id": "uuid",
    "fullName": "John Doe",
    "email": "john@example.com",
    "role": "CUSTOMER",
    "isActive": true,
    "createdAt": "2026-12-24T12:00:00.000Z",
    "updatedAt": "2026-12-24T12:00:00.000Z"
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `400` - Invalid input (missing fields, weak password, invalid email)
- `409` - Email already registered

**Password Requirements:**
- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number
- At least one special character (@$!%*?&#)

---

#### Login
```
POST /api/v1/auth/login
```

Authenticates an existing user and returns a JWT access token.

**Request Body:**
```json
{
  "email": "john@example.com",
  "password": "SecurePassword123!"
}
```

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "user": {
      "id": "uuid",
      "fullName": "John Doe",
      "email": "john@example.com",
      "role": "CUSTOMER",
      "isActive": true
    }
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `400` - Invalid input (missing email/password, malformed email)
- `401` - Invalid credentials or inactive account

**Security Features:**
- Passwords verified using bcrypt
- Generic error messages (no user enumeration)
- Inactive accounts cannot login
- Email normalized to lowercase

**JWT Token Usage:**

After successful login, include the access token in subsequent requests:

```bash
# Using curl
curl -X GET http://localhost:3000/api/v1/protected-endpoint \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# Using JavaScript fetch
fetch('http://localhost:3000/api/v1/protected-endpoint', {
  headers: {
    'Authorization': 'Bearer YOUR_ACCESS_TOKEN'
  }
});
```

**JWT Token Structure:**

The JWT token contains:
```json
{
  "sub": "user-uuid",
  "email": "john@example.com",
  "role": "CUSTOMER",
  "iat": 1234567890,
  "exp": 1234654290
}
```

**Token Expiration:**
- Default: 24 hours (configurable via `JWT_EXPIRES_IN`)
- Recommended for production: 15 minutes with refresh token

---

#### Get Current User
```
GET /api/v1/auth/me
```

Returns the authenticated user's profile information.

**Authentication Required:** Yes (JWT Bearer token)

**Request Headers:**
```
Authorization: Bearer <access_token>
```

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "User profile retrieved successfully",
  "data": {
    "id": "uuid",
    "fullName": "John Doe",
    "email": "john@example.com",
    "role": "CUSTOMER",
    "isActive": true
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)

---

### Authorization & Access Control

#### Customer Access Test
```
GET /api/v1/access/customer
```

Test endpoint to verify customer-level access.

**Access:** CUSTOMER and ADMIN roles  
**Authentication Required:** Yes

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Customer access granted",
  "data": {
    "accessLevel": "CUSTOMER",
    "authenticatedUser": {
      "id": "uuid",
      "email": "user@example.com",
      "role": "CUSTOMER"
    }
  }
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)

---

#### Admin Access Test
```
GET /api/v1/access/admin
```

Test endpoint to verify administrator access.

**Access:** ADMIN role only  
**Authentication Required:** Yes

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Administrator access granted",
  "data": {
    "accessLevel": "ADMIN",
    "authenticatedUser": {
      "id": "uuid",
      "email": "admin@example.com",
      "role": "ADMIN"
    }
  }
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)
- `403` - Forbidden (insufficient permissions)

---

### Access Control Matrix

| Endpoint | No Auth | CUSTOMER | ADMIN |
|----------|---------|----------|-------|
| POST /auth/register | ✓ | ✓ | ✓ |
| POST /auth/login | ✓ | ✓ | ✓ |
| GET /auth/me | ✗ | ✓ | ✓ |
| GET /access/customer | ✗ | ✓ | ✓ |
| GET /access/admin | ✗ | ✗ | ✓ |

---

### How to Generate a Secure JWT Secret

For production deployment, generate a strong JWT secret:

```bash
# Using Node.js crypto
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Using OpenSSL
openssl rand -hex 64

# Using PowerShell (Windows)
[Convert]::ToBase64String((1..64|%{Get-Random -Minimum 0 -Maximum 255}))
```

**⚠️ Never commit JWT_SECRET to version control!**

---

## 🏃 Running the Application

```bash
# Development mode
npm run start:dev

# Production mode
npm run build
npm run start:prod

# Debug mode
npm run start:debug
```

The API will be available at `http://localhost:3000/api`

## 🧪 Testing

```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov

# Watch mode
npm run test:watch
```

## 📚 API Documentation

Once the application is running, access Swagger documentation at:
```
http://localhost:3000/api/docs
```

## 🔑 API Versioning

All endpoints are prefixed with `/api/v1`:

```
http://localhost:3000/api/v1/auth/login
http://localhost:3000/api/v1/users
```

## 📁 Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma       # Database schema
│   ├── migrations/         # Database migrations
│   └── seed.ts            # Database seeding script
├── src/
│   ├── auth/              # Authentication module
│   ├── users/             # User management module
│   ├── prisma/            # Prisma service
│   ├── common/            # Shared utilities
│   │   ├── decorators/   # Custom decorators
│   │   ├── guards/       # Authentication & authorization guards
│   │   ├── filters/      # Exception filters
│   │   ├── interceptors/ # Response interceptors
│   │   └── dto/          # Data transfer objects
│   ├── app.module.ts     # Root module
│   └── main.ts           # Application entry point
├── test/                  # E2E tests
├── .env                   # Environment variables (not in git)
├── .env.example          # Example environment variables
├── package.json
├── tsconfig.json
└── nest-cli.json
```

## 🔐 Default Admin Credentials

After running the seed script, use these credentials to login as admin:

```
Email: admin@ecocart.com
Password: AdminSecure123!
```

**⚠️ Change these credentials in production!**

## 📝 Available Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Build the application |
| `npm run start:dev` | Start in development mode |
| `npm run start:prod` | Start in production mode |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Run E2E tests |
| `npm run prisma:migrate` | Run database migrations |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:seed` | Seed database |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm run prisma:validate` | Validate Prisma schema |
| `npm run db:setup` | Automated database setup (Windows) |
| `npm run db:verify` | Verify database connection |
| `npm run test:registration` | Manual registration test |
| `npm run test:login` | Manual login test (node test-login.js) |
| `npm run test:rbac` | Manual RBAC test (node test-rbac.js) |
| `npm run test:security` | Comprehensive security tests (60+ tests) |

## 🌐 CORS Configuration

CORS is configured to allow requests from:
- `http://localhost:5173` (Vite frontend)
- Configured `FRONTEND_URL` from environment

## 🛡️ Security Features

- **Password hashing** with bcrypt (10 rounds, configurable)
- **JWT-based authentication** with signature verification
- **Role-based access control (RBAC)**
  - CUSTOMER role (default for registration)
  - ADMIN role (assigned via seed/admin process)
- **Rate limiting** (5 auth requests/minute, 10 global requests/minute)
- **Input validation** on all endpoints (class-validator)
- **Global exception handling** with generic error messages
- **SQL injection protection** via Prisma parameterized queries
- **Environment validation** at startup
- **Database role authority** (roles never trusted from client)
- **Protected endpoints** with JWT + Role guards
- **CORS configuration** for specific origins
- **No sensitive data exposure** (passwords, hashes, secrets)

---

## 🔒 Security Best Practices

### Production Deployment

**Before deploying to production**:

1. **Generate a strong JWT secret** (minimum 64 characters):
   ```bash
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```

2. **Update environment variables**:
   ```env
   JWT_SECRET="<your-generated-secret-128-chars>"
   JWT_EXPIRES_IN="15m"
   NODE_ENV="production"
   ```

3. **Enable SSL/TLS** for database connections

4. **Configure production CORS** origins

5. **Set up monitoring** and alerts

6. **Enable database backups**

### Environment Validation

The application validates required environment variables on startup:
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - JWT signing secret
- `JWT_EXPIRES_IN` - Token expiration

**Production Safeguards**:
- Fails to start with weak JWT secrets in production
- Warns about development secrets in development mode
- Validates secret length (minimum 32 characters)

### Rate Limiting

**Global**: 10 requests per minute  
**Authentication**:
- Registration: 5 per minute
- Login: 5 per minute

Exceeding limits returns HTTP 429 (Too Many Requests).

---

## 🔐 Role-Based Access Control

### User Roles

- **CUSTOMER**: Default role for all registrations
- **ADMIN**: Administrative access (seed script only)

### Role Assignment Rules

- Registration always creates CUSTOMER accounts
- ADMIN role cannot be assigned via registration
- Roles are enforced at the application level
- Database role is always authoritative
- JWT strategy validates role on every request

### Protecting Endpoints

```typescript
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { Roles } from './auth/decorators/roles.decorator';
import { Role } from '@prisma/client';

// Require authentication only
@UseGuards(JwtAuthGuard)
@Get('profile')
async getProfile() {
  // Any authenticated user
}

// Require specific role
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.ADMIN)
@Get('orders')
async getOrders() {
  // Both CUSTOMER and ADMIN allowed
}

// Admin only
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Delete('users/:id')
async deleteUser() {
  // Only ADMIN allowed
}
```

### Getting Current User

```typescript
import { CurrentUser } from './auth/decorators/current-user.decorator';

@Get('profile')
@UseGuards(JwtAuthGuard)
async getProfile(@CurrentUser() user: any) {
  // user contains: id, email, fullName, role, isActive
  return user;
}
```

## 📊 Database Schema

### User Model

```prisma
model User {
  id           String   @id @default(uuid())
  fullName     String
  email        String   @unique
  passwordHash String
  role         Role     @default(CUSTOMER)
  isActive     Boolean  @default(true)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

enum Role {
  CUSTOMER
  ADMIN
}
```

## 🤝 Contributing

1. Create a new branch
2. Make your changes
3. Write/update tests
4. Ensure all tests pass
5. Submit a pull request

## 📄 License

ISC
=======
# Eco-Cart API

NestJS API foundation for Eco-Cart. Product catalogue routes, JWT
authentication, an orders module, and a payment-event worker are not yet
integrated. The cart, checkout orchestration, and Chapa gateway boundary are
implemented against the existing Prisma foundation. See the
[repository README](../README.md) for teammate onboarding and production
hosting plans.

## Requirements

- Node.js and npm
- Docker Desktop for local PostgreSQL/RabbitMQ, or access to a Neon development
  branch

## Setup

From this directory:

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env` locally. Keep the local Docker database settings, or configure
your own Neon connections:

- `DATABASE_URL`: pooled URL for a read/write application role
- `DIRECT_URL`: matching unpooled URL for migrations
- `JWT_SECRET`: unique random secret for local development
- `FRONTEND_URL`: allowed frontend origin for local CORS
- `CHAPA_ENV=mock` for local work; use `chapa` only with a configured merchant
  account and real server-side credentials

Never commit `.env`, use a production secret for development, or use the
database owner URL for normal application requests.

To use local PostgreSQL and RabbitMQ, start them from the repository root:

```powershell
docker compose up -d postgres rabbitmq
```

Generate Prisma Client, apply the checked-in migration, and seed the catalogue:

```powershell
npm run prisma:generate
npm run prisma:migrate:deploy
npm run db:seed
```

`npm run db:seed` loads `.env` and is safe to rerun: it inserts missing
categories and products, keeps existing rows unchanged, and creates the admin
user only when that email does not exist yet. It skips itself with a log
message when `NODE_ENV=production`. The backend container also runs this seed
automatically at startup under Docker Compose. The current development seed
contains 20 products in 6 categories. Do not use it as a production data
import.

Start the API in watch mode:

```powershell
npm run start:dev
```

The API prefix is `/api/v1`. The current health endpoint is
`GET /api/v1/health`; it only reports process status and is not yet a
database-readiness check.

## Cart and checkout API

Cart endpoints use the existing Prisma models and return monetary values in
integer cents:

- `GET /api/v1/cart`
- `GET /api/v1/cart/quote`
- `POST /api/v1/cart/items` with `{ "productId": "<uuid>", "quantity": 1 }`
- `PATCH /api/v1/cart/items/:itemId` with `{ "quantity": 2 }` (absolute quantity)
- `DELETE /api/v1/cart/items/:itemId`
- `POST /api/v1/checkout` with `Idempotency-Key` and
  `{ "shippingAddress": { "fullName", "email", "phone", "address", "city", "region", "postalCode", "country" }, "payment": { "provider": "chapa", "currency": "USD", "customer": { "email", "firstName", "lastName", "phoneNumber" } } }`
- `POST /api/v1/payments/:merchantReference/verify` (authenticated owner)
- `POST /api/v1/payments/chapa/webhook` (Chapa HMAC signature required)

Cart request DTOs are validated globally; unknown fields are rejected, and
the authenticated user ID always comes from `request.user.sub`.
Shipping validation requires all eight listed fields; postal codes are treated
as country-specific strings rather than US ZIP codes. The quote and checkout
read current product prices and stock; clients must not submit prices, totals,
payment outcomes, or card data. Both use USD, apply 8% tax rounded to the
nearest cent (half-up), and charge 599 cents shipping for non-empty subtotals
up to and including 5000 cents; shipping is free above 5000 cents. Checkout
creates a `PENDING_PAYMENT` order and immutable item-price snapshots, reserves
stock for 15 minutes, and creates a pending `PaymentTransaction` in the same
serializable transaction. Gateway initialization happens after commit and
uses the persisted attempt key. The cart is retained while payment is pending,
and only purchased quantities are removed after independently verified
success. Reuse an idempotency key only for the same shipping and payment
customer payload.

The payment API returns a hosted `checkoutUrl`; the client must redirect the
customer to that URL. After the customer returns, call the authenticated
verification endpoint. A browser redirect or webhook body is never accepted
as proof of payment. See [payments-chapa.md](docs/payments-chapa.md) for
provider configuration, API contracts, and lifecycle details.

### Team integration contracts

- **Auth:** these routes require `JwtAuthGuard`. No JWT guard/strategy exists
  in this foundation, so the current integration boundary rejects requests by
  default. The auth module must replace/integrate that guard and populate
  `request.user.sub` with the authenticated customer's UUID. This also applies
  to payment verification, which is scoped to the order owner. Do not enable
  a permissive production guard; route tests can override the guard with a
  test-only mock.
- **Catalogue:** cart and checkout requests identify products by the `Product`
  UUID. Catalogue responses should expose that stable ID; client prices are
  display-only.
- **Orders (KAN-4):** this branch supplies a typed `CheckoutOrderPort` and a
  Prisma adapter because the teammate Orders module is not present locally.
  KAN-4 must integrate its real lifecycle service, schedule
  `PaymentService.expireDueReservations`, and connect an outbox publisher.
  Expiry is also checked lazily during checkout and payment verification; this
  is not a substitute for the scheduled worker.
- **Payments (KAN-5):** this branch supplies a provider abstraction, a
  pending-by-default mock, and a Chapa v2 adapter. The live adapter is not
  operational until merchant credentials, HTTPS URLs, webhook registration,
  and account currency eligibility are configured. The Chapa webhook is a
  notification only; the server calls Chapa verification and checks reference,
  amount, and currency before changing state.
- **Swagger:** no shared Swagger setup exists in the current backend foundation.
  Add cart endpoint annotations when the shared Swagger module/bootstrap is
  agreed on; this feature does not introduce a competing Swagger setup.

## Database workflow

- Edit `prisma/schema.prisma` on a feature branch.
- Create a migration on a disposable development database with
  `npm run prisma:migrate`.
- Review the generated SQL, including constraints, and commit both the schema
  and migration files.
- Apply committed migrations to an existing environment with
  `npm run prisma:migrate:deploy`.
- Keep each developer's Neon branch and role separate when practical. Never
  use production as a development or shadow database.

The checked-in initial migration has been applied to the Neon development
database. The production database must be separate and receive migrations
through a controlled release step using an unpooled migration connection.

## Tests and build

```powershell
npm test -- --runInBand
npm run test:e2e
npm run build
```

`npm run start:prod` starts the compiled API from `dist/`. Production hosting
is not configured yet. Before deployment, implement the application features,
production configuration validation, security controls, database-aware
readiness, and operational monitoring.
>>>>>>> origin/main
