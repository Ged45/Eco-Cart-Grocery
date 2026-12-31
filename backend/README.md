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

Implemented modules include authentication (JWT, role guard), orders with
transactional outbox events, Brevo email notifications, admin sales reports,
and PDF/Excel exports. See
[docs/order-notifications-sales-reports.md](../docs/order-notifications-sales-reports.md)
for endpoints, environment variables, and manual verification steps.


`npm run start:prod` starts the compiled API from `dist/`. Production hosting
is not configured yet. Before deployment, implement the application features,
production configuration validation, security controls, database-aware
readiness, and operational monitoring.
