# Eco-Cart Grocery — Full Project Documentation

This is the single reference document for the Eco-Cart Grocery platform. It
describes the system, its components, interfaces, data model, setup, testing,
and deployment. Other files in `docs/` give more detail on specific topics.

## 1. Project Summary

Eco-Cart Grocery is a component-based e-commerce platform for grocery shopping.
It keeps the existing React storefront and adds a NestJS REST API with
PostgreSQL, Redis, and RabbitMQ support. It supports two roles:

- **Customer**: browse products, manage a cart, check out with sandbox
  payment, view orders and notifications, and update a profile.
- **Admin**: manage products, categories, orders, users, payments,
  notifications, and sales reports.

The project uses a modular monolith: each backend component is its own NestJS
module with clear boundaries. Synchronous flows use REST calls. Asynchronous
order notifications use a transactional outbox table.

Repository: `https://github.com/Ged45/Eco-Cart-Grocery.git`

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router 6, Tailwind CSS 4, Recharts, lucide-react, framer-motion |
| Backend | NestJS 11, TypeScript, class-validator, Swagger/OpenAPI |
| Database | PostgreSQL 16 via Prisma ORM 6 |
| Cache | Redis 7 (optional) |
| Messaging | RabbitMQ 4 (optional); order notifications use the outbox table and processor |
| Email | Brevo HTTP API; mock log when not configured |
| Payments | Mock Chapa gateway by default; live Chapa adapter when `CHAPA_ENV=chapa` |
| Exports | PDFKit (PDF), ExcelJS (Excel) |
| Tests | Jest, Supertest, real PostgreSQL for integration/E2E |
| Containers | Docker, Docker Compose, separate backend and frontend images |
| CI/CD | GitHub Actions, Render deploy hooks |

## 3. Repository Layout

```text
.
├── src/                      React frontend
│   ├── api/                  API client, report helpers
│   ├── components/           Header, Footer, CartDrawer, AdminNav, AdminShell, etc.
│   ├── context/              AuthContext, CartContext
│   ├── pages/                Storefront, account, auth, checkout, admin pages
│   ├── routes.jsx            React Router route table
│   └── App.jsx               Storefront layout and route guards
├── backend/
│   ├── src/                  NestJS modules (auth, products, cart, ...)
│   ├── prisma/               Schema, migrations, seed data
│   ├── test/                 Jest integration/E2E configuration
│   ├── docs/                 Payment adapter notes
│   └── Dockerfile
├── contracts/asyncapi.yaml   Catalogue event contract
├── docs/                     Project documentation and diagrams
├── docker-compose.yml        Local full stack
├── Dockerfile                Frontend nginx image
├── nginx.conf                SPA fallback and API proxy
├── render.yaml               Render static-site rewrite
├── vercel.json               Vercel rewrite
├── .github/workflows/        CI and deploy workflows
└── README.md                 Quick start and onboarding
```

## 4. Architecture

### 4.1 Composition

- **Hierarchical composition** for synchronous REST flows:
  Auth → Products → Cart → Checkout → Orders.
- **Event-driven composition** for async work: order and account events are
  written to `OutboxEvent` in the same database transaction. A polling
  processor creates notifications and sends emails.
- **Adapter pattern** for payments: `PAYMENT_GATEWAY` resolves to either the
  mock gateway or the live Chapa gateway.
- **Port/adapter seam** for checkout orders: `CHECKOUT_ORDER_PORT` is
  implemented by the Prisma adapter in `orders/`.

### 4.2 Backend Components

| Component | Module | Responsibility | Main data |
|---|---|---|---|
| Authentication & User Management | `auth/` | Register, email verification, login, refresh, profile, admin user management, RBAC | User, EmailVerificationToken |
| Product Catalogue | `products/`, `categories/` | Product CRUD, category CRUD, search, filter, sort, pagination, stock adjust/reserve/release | Product, Category |
| Cart & Checkout | `cart/`, `checkout/` | Server-side cart, quote, idempotent checkout, payment initialization | Cart, CartItem |
| Order Management | `orders/` | Order creation, history, status transitions, cancellation, expiry, admin order views | Order, OrderItem, OrderStatusHistory |
| Payment Adapter | `payments/` | Gateway selection, verification, webhook handling, reservation expiry | PaymentTransaction |
| Notification Service | `notifications/`, `messaging/` | Outbox processing, in-app notifications, Brevo email, retry | Notification, OutboxEvent |
| Report Management | `reports/` | Sales, revenue, product, category, payment, order reports; PDF/Excel export | Read-only aggregates |
| Shared support | `prisma/`, `cache/`, `common/`, `auth/` | Database client, Redis cache, admin guard, UUID/slug helpers | — |

### 4.3 Frontend Structure

- `src/routes.jsx` defines the route table.
- Storefront routes use `App.jsx` with `Header`, `Footer`, and `CartDrawer`.
- Admin routes (`/admin`, `/admin/products`, `/admin/categories`,
  `/admin/payments`, `/admin/users`, `/admin/notifications`,
  `/admin/reports`) render inside `AdminShell` with `AdminNav` and without the
  storefront header/footer/cart drawer.
- `src/context/AuthContext.jsx` stores the session in
  `localStorage["ecocart.session"]` with `user`, `accessToken`, and
  `refreshToken`. `src/api/client.js` adds the Bearer token and retries one
  time after a refresh on HTTP 401.
- `VITE_API_BASE_URL` sets the API origin or base. The client adds `/api/v1`
  when it is missing. The Vite dev server and nginx proxy `/api` to the
  backend.

### 4.4 UML and ER Diagrams

Rendered and source diagrams are in `docs/diagrams/`:

- `component-diagram.mmd`, `.svg`, `.png`
- `er-diagram.mmd`, `.svg`, `.png`

The component definitions and Mermaid source are also in
`docs/component-architecture.md`. The ER diagram and table details are in
`docs/database-design.md`.

## 5. Frontend Routes and Features

| Route | Page | Notes |
|---|---|---|
| `/` | `home-shop.jsx` | Product catalogue, search, category filter, pagination |
| `/product/:productId` | `product-detail.jsx` | Product detail and add to cart |
| `/categories` | `categories.jsx` | Category browsing |
| `/cart` | `cart.jsx` | Cart page |
| `/checkout` | `checkout.jsx` | Shipping form, payment, auto-redirect to hosted checkout |
| `/mock-checkout/:reference` | `mock-checkout.jsx` | Sandbox test page: success/failure simulation |
| `/checkout/return` (aliases: `/payment/return`, `/payment/success`, `/chapa/return`) | `checkout-return.jsx` | Payment-return page: verifies the pending payment with the server and shows the result |
| any unknown route | `not-found.jsx` | Friendly "Page not found" page; payment-return paths and URLs with a payment reference still run verification |
| `/login` | `login.jsx` | Login; shows resend-verification option when email is unverified |
| `/signup` | `signup.jsx` | Registration; shows "check your email" state |
| `/verify-email?token=...` | `verify-email.jsx` | Verifies email and starts a session |
| `/forgot-password` | `forgotpassword.jsx` | Password reset guidance page |
| `/account` | `account.jsx` | Profile, orders, notifications. When logged out, shows only "Log in" and "Create account" buttons |
| `/about`, `/contact` | `about.jsx`, `contact.jsx` | Static pages |
| `/admin` | `admin.jsx` | Admin dashboard, orders and products |
| `/admin/products`, `/admin/categories`, `/admin/payments`, `/admin/users`, `/admin/notifications` | `admin-panels.jsx` | Admin panels |
| `/admin/reports` | `admin-reports.jsx` | Sales reports, filters, charts, PDF/Excel download |

Important frontend behavior:

- The account page requires a real backend `accessToken`. Demo sessions do not
  unlock it.
- Admin pages are guarded by role in the UI. The API still enforces admin
  access on every admin route.
- On checkout, the frontend sends `currency: "ETB"` by default and the phone
  number as typed. The backend normalizes the phone before calling Chapa.
- If the backend returns a hosted checkout URL, the browser redirects to it
  automatically.
- If the API is unreachable, the shop can fall back to local demo catalogue
  data. Demo product IDs are not valid backend UUIDs for cart calls.

## 6. Authentication and Email Verification

### 6.1 Roles

- `CUSTOMER` (default)
- `ADMIN`

JWT access tokens are signed with `JWT_SECRET` (default lifetime `15m`).
Refresh tokens have a default lifetime of `7d`.
`JwtAuthGuard` validates the Bearer token. `AdminRoleGuard` and
`RolesGuard` + `@Roles('ADMIN')` protect admin routes.

### 6.2 Registration and verification flow

1. `POST /api/v1/auth/register` creates a user with `emailVerified=false`
   and a bcrypt password hash (cost 12).
2. The server creates a random verification token, stores only its SHA-256
   hash in `EmailVerificationToken`, and sets a 24-hour expiry. Older unused
   tokens for that user are deleted.
3. Brevo sends a link: `<FRONTEND_URL>/verify-email?token=<raw token>`.
   When Brevo is not configured, the email service logs a mock message.
   Email failure is non-fatal; the response sets `verificationEmailSent=false`.
4. `POST /api/v1/auth/verify-email` validates the token, marks it used, sets
   `emailVerified=true` and `emailVerifiedAt`, writes a `user.registered`
   outbox event, and returns a session (`user`, `accessToken`, `refreshToken`).
5. Login is blocked with HTTP 403 until the email is verified. A customer can
   request a new link with `POST /api/v1/auth/resend-verification`.
6. Changing the email in the profile sets `emailVerified=false` and sends a
   new verification email.

Existing users were marked verified by migration
`20261226000000_email_verification`.

### 6.3 Account management

- `GET /auth/me` returns the public profile.
- `PATCH /auth/me` updates `fullName`, `phone`, `email`, and password
  (`currentPassword` is required to set `newPassword`).
- Admin user update cannot deactivate the admin's own account (403).
- Admin user delete cannot delete the admin's own account (403) and returns
  404 for a missing user. Deletion runs in one transaction:
  `paymentTransaction.deleteMany` → `order.deleteMany` → `user.delete`.

## 7. REST API Reference

Base path: `/api/v1`. Swagger UI: `/api/docs` (outside the `/api/v1` prefix).
OpenAPI export: `npm run openapi:export` in `backend/`.

### 7.1 Auth

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | Create a customer and send verification email |
| POST | `/auth/verify-email` | Public | Verify token and return a session |
| POST | `/auth/resend-verification` | Public | Send a new verification email |
| POST | `/auth/login` | Public | Log in (verified accounts only) |
| POST | `/auth/refresh` | Public | Exchange refresh token for a new pair |
| POST | `/auth/logout` | Public | Client-side logout acknowledgement |
| GET | `/auth/me` | JWT | Get current profile |
| PATCH | `/auth/me` | JWT | Update profile or password |
| GET | `/admin/users` | ADMIN | List users |
| PATCH | `/admin/users/:id` | ADMIN | Update role or active state |
| DELETE | `/admin/users/:id` | ADMIN | Delete user with orders and payments |

### 7.2 Products and categories

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/products` | Public | Search (`q`), filter, sort, paginate |
| GET | `/products/:idOrSlug` | Public | Get by UUID, legacy ID, or slug |
| POST | `/products` | ADMIN | Create product |
| PATCH | `/products/:id` | ADMIN | Update product |
| DELETE | `/products/:id` | ADMIN | Delete product |
| PATCH | `/products/:id/stock` | ADMIN | Adjust stock with a delta and reason |
| POST | `/products/:id/stock/reserve` | Public | Atomically reserve stock |
| POST | `/products/:id/stock/release` | Public | Release reserved stock |
| GET | `/categories` | Public | List categories |
| POST | `/categories` | ADMIN | Create category |
| PATCH | `/categories/:id` | ADMIN | Update category |
| DELETE | `/categories/:id` | ADMIN | Delete category |

Prices are stored in integer cents. Stock reservation returns HTTP 409 when
stock is insufficient.

### 7.3 Cart and checkout

All cart and checkout routes require a customer JWT.

| Method | Path | Purpose |
|---|---|---|
| GET | `/cart` | Get the current user's cart |
| GET | `/cart/quote` | Get totals; quote currency is ETB |
| POST | `/cart/items` | Add a product (`productId`, `quantity`) |
| PATCH | `/cart/items/:itemId` | Change quantity |
| DELETE | `/cart/items/:itemId` | Remove an item |
| POST | `/checkout` | Create order, reserve stock, initialize payment |
| GET | `/checkout/pending` | Get the account's checkout that is still awaiting payment (or `null`) |

Checkout rules:

- Requires the `Idempotency-Key` header: 8–128 URL-safe characters.
- Request body contains `shippingAddress` and `payment` (`provider`, `currency`,
  and `customer` with email, first name, last name, and phone number).
- `currency` accepts `USD` or `ETB`.
- The server computes all amounts from current catalogue prices.
- One serializable transaction creates the order, snapshots order items,
  reserves stock, creates a pending `PaymentTransaction`, and writes outbox
  events. A concurrent checkout with a different key is rejected while the
  reservation is active.
- The same key with the same request returns the same result. The same key
  with a different request returns HTTP 409.
- Reservations expire after 15 minutes. Lazy expiry runs before new checkouts
  and before verification.
- The cart upsert race (`P2002` on `Cart.userId`) is handled by fetching the
  existing cart.

Response fields include order amounts and status, `items`, `reservationExpiresAt`,
and `payment` (`status`, `provider`, `transactionReference`, `checkoutUrl`).

### 7.4 Payments

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/payments/:merchantReference/verify` | JWT (owner) | Verify a payment; mock mode accepts `?scenario=success\|failure\|pending` |
| POST | `/payments/chapa/webhook` | Chapa signature | Prompt server-side verification of a payment |

Verification checks that `merchantReference`, integer-cent amount, and
currency match the stored attempt. Outcomes:

- **Success**: payment `SUCCEEDED`, order `CONFIRMED`, matching purchased cart
  quantities are cleared, notification event emitted.
- **Failure**: payment `FAILED`, order `CANCELLED`, reserved stock is released
  once, notification event emitted.
- **Pending**: order and reservation stay unchanged.
- **Expired reservation**: the server asks Chapa to cancel the hosted payment.
  Pending stays held; failure releases stock; success confirms the order.

The webhook requires the raw request body and a valid `x-chapa-signature`.
The webhook status is not trusted; the server always verifies with Chapa.

#### Payment gateways

- `CHAPA_ENV=mock` (default): `MockChapaGateway` returns a mock checkout URL
  and keeps payments pending until verification. It is not allowed when
  `NODE_ENV=production`.
- `CHAPA_ENV=chapa`: `LiveChapaGateway` calls Chapa. It requires
  `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_BASE_URL`,
  `CHAPA_CALLBACK_URL`, `CHAPA_RETURN_URL`, and `CHAPA_MODE` (`test` or
  `live`). It sends `CHAPA_MODE` as the webhook mode and rejects a mismatch.
  Set `CHAPA_RETURN_URL` to the frontend page
  `https://<frontend-host>/checkout/return` (not the backend origin). Set
  `CHAPA_CALLBACK_URL` to `https://<backend-host>/api/v1/payments/chapa/webhook`.

#### Phone numbers for Chapa

The live gateway converts customer phone numbers to Chapa's international
format so Chapa detects Ethiopia and enables local payment methods:

- `251902884540` → `251902884540`
- `+251 911 123 456` → `251911123456`
- `0911123456` → `251911123456`
- `0900123456` → `251900123456`

The database keeps the number as the customer typed it. A local-format phone
on the hosted Chapa page can show only "Test Bank Payment" and the error
"this payment method is not enabled for this country".

Chapa v2 test numbers: `251900000000` (telebirr/CBE Birr/COOPPay-ebirr
success), `251911111111` (insufficient funds), `251922222222` (user
cancellation), `251933333333` (timeout/incomplete); M-Pesa uses `251700…`
numbers. Enable the payment methods in the Chapa test dashboard.

### 7.5 Orders

Order routes accept a Bearer JWT. The JWT is always authoritative. In
non-production only, legacy `x-user-id` and `x-admin-id` headers remain as a
test bridge; they are ignored in production.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/orders` | JWT | Create order directly (requires `Idempotency-Key`) |
| GET | `/orders` | JWT | List own orders (`limit`, `offset`, `status`) |
| GET | `/orders/:id` | JWT owner | Get one order |
| GET | `/orders/:id/status-history` | JWT owner | Status history |
| POST | `/orders/:id/cancel` | JWT owner | Cancel an order |
| PATCH | `/orders/:id/status` | ADMIN | Change status and emit notification event |
| POST | `/orders/expire-pending` | ADMIN | Expire due pending orders |
| GET | `/admin/orders` | ADMIN | List all orders |
| GET | `/admin/orders/:id` | ADMIN | Get any order |
| GET | `/admin/orders/:id/status-history` | ADMIN | Any order's status history |

Statuses: `PENDING_PAYMENT`, `CONFIRMED`, `PROCESSING`, `SHIPPED`,
`DELIVERED`, `CANCELLED`, `EXPIRED`. Status changes are recorded in
`OrderStatusHistory`.

### 7.6 Notifications

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/notifications` | JWT | List own notifications (`page`, `limit`) |
| PATCH | `/notifications/:id/read` | JWT | Mark one notification read |
| POST | `/notifications/read-all` | JWT | Mark all notifications read |
| GET | `/admin/notifications` | ADMIN | List all notification history |
| POST | `/admin/notifications/:id/retry-email` | ADMIN | Retry email delivery |
| POST | `/admin/notifications/process-outbox` | ADMIN | Process pending outbox now |

### 7.7 Reports

All report routes require ADMIN. Optional filters: `startDate`, `endDate`,
`status`, `userId`, `productId`, `categoryId`. Invalid dates or a start date
after the end date return HTTP 400. Pagination uses `page` and `limit`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/reports/summary` | Totals, paid revenue, average order value, sales over time |
| GET | `/reports/sales-by-product` | Revenue by product (paginated) |
| GET | `/reports/sales-by-category` | Revenue by category |
| GET | `/reports/payments` | Payment success/failure report |
| GET | `/reports/orders` | Detailed order rows (paginated) |
| GET | `/reports/export/pdf` | PDF report download |
| GET | `/reports/export/excel` | Excel workbook download |

Revenue uses only payments with status `SUCCEEDED`. Cancelled and unpaid
orders do not count. Exports use the same filters and helper as the dashboard
and cap detail rows at 500. The Excel file has `Summary`, `Orders`, and
`Products` sheets. The PDF has branding, period, filters, summary, and an
order table.

### 7.8 Health

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Process health status |

The health route reports process status only; it does not check database or
broker readiness. The backend root `/` returns `Cannot GET /` because the
global prefix is `api/v1`.

## 8. Notifications and Outbox

- Order creation and status changes write an `OutboxEvent` in the same
  transaction as the order change.
- Events: `order.created`, `order.confirmed`, `order.processing`,
  `order.shipped`, `order.delivered`, `order.cancelled`, plus
  `user.registered`.
- `OutboxProcessor` polls every 5 seconds, processes up to 20 pending events,
  marks them `PUBLISHED`, and retries failures with exponential back-off
  (10s, 20s, 40s, 80s) up to 5 attempts. It is disabled when
  `NODE_ENV=test` or `OUTBOX_PROCESSOR_ENABLED=false`.
- In-app notifications use unique `(userId, eventId)` to suppress duplicates.
- Brevo sends email through `POST https://api.brevo.com/v3/smtp/email`. When
  `BREVO_API_KEY` or `BREVO_SENDER_EMAIL` is empty, the sender logs a
  `[MOCK EMAIL]` line. The sender address must be verified in Brevo.
- RabbitMQ carries catalogue events using the contract in
  `contracts/asyncapi.yaml` (types: `product.created`, `product.updated`,
  `product.deleted`, `product.stock.updated`, `product.stock.low`, producer
  `product-catalogue-module`). Notification delivery works when the broker is
  offline because the outbox table is the source of truth.

## 9. Data Model

Full ER diagram and field lists are in `docs/database-design.md`. Main models:

| Model | Purpose | Key constraints |
|---|---|---|
| `User` | Customer and admin accounts | unique `email`; `role` enum; `emailVerified`, `emailVerifiedAt` |
| `EmailVerificationToken` | Email verification links | unique `tokenHash`; cascades with user |
| `Category` | Product categories | unique `slug` |
| `Product` | Grocery products | unique `slug`, unique nullable `legacyId`; price in cents |
| `Cart` | One cart per user | unique `userId`; cascades with user |
| `CartItem` | Cart lines | unique `(cartId, productId)` |
| `Order` | Customer orders | unique `(userId, idempotencyKey)`; `requestHash`; reservation fields |
| `OrderItem` | Order line snapshots | product name, unit, unit price, quantity |
| `PaymentTransaction` | Payment attempts | unique `attemptKey`, unique nullable `providerRef` |
| `OrderStatusHistory` | Status audit trail | from/to status, changed by, note |
| `Notification` | In-app notifications | unique `(userId, eventId)` |
| `OutboxEvent` | Async event outbox | status `PENDING`/`PUBLISHED`, attempts, `availableAt` |

Enums: `Role` (`CUSTOMER`, `ADMIN`), `OrderStatus`, `PaymentStatus`
(`PENDING`, `SUCCEEDED`, `FAILED`), `OutboxStatus`.

Migrations are in `backend/prisma/migrations/`:

- `0_init` — baseline schema.
- `20261225000000_auth_phone_order_history` — phone and order history fields.
- `20261225212809_fix_notification_eventid` — notification uniqueness fix.
- `20261226000000_email_verification` — verification table and flags; existing
  users are marked verified.

Seed script: `backend/prisma/seed.ts` using `backend/prisma/products.seed.json`.
It creates missing categories and products, leaves existing rows unchanged,
and is safe to rerun. It creates the admin user only when
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are both set (password at least
12 characters). It skips when `NODE_ENV=production`. Under Docker Compose the
backend container runs migrate, seed, then start.

## 10. Configuration

### 10.1 Backend environment (`backend/.env`, template `backend/.env.example`)

| Variable | Required | Default / notes |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `DIRECT_URL` | Yes | Direct connection for migrations |
| `JWT_SECRET` | Yes | Random secret; generate locally, never commit |
| `JWT_EXPIRES_IN` | No | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` |
| `OUTBOX_PROCESSOR_ENABLED` | No | `true`; set `false` to disable polling |
| `PORT` | No | `3000` |
| `NODE_ENV` | No | `development`; `production` blocks mock payment and seed |
| `FRONTEND_URL` | Yes in deployment | CORS origin and email link base; default `http://localhost:5173` |
| `CHAPA_ENV` | No | `mock` (default) or `chapa` |
| `CHAPA_MODE` | Live adapter | `test` or `live`; required in production |
| `CHAPA_SECRET_KEY` | Live adapter | Server-side Chapa API key |
| `CHAPA_WEBHOOK_SECRET` | Live adapter | Webhook HMAC secret |
| `CHAPA_BASE_URL` | Live adapter | Usually `https://api.chapa.global` |
| `CHAPA_CALLBACK_URL` | Live adapter | HTTPS callback value |
| `CHAPA_RETURN_URL` | Live adapter | HTTPS customer return URL |
| `RABBITMQ_URL` | No | RabbitMQ connection string |
| `REDIS_URL` | No | Redis connection string (optional) |
| `BREVO_API_KEY` | No | Brevo email API key; empty means mock email |
| `BREVO_SENDER_EMAIL` | No | Verified Brevo sender address |
| `SEED_ADMIN_EMAIL` | No | Development admin seed email |
| `SEED_ADMIN_PASSWORD` | No | Development admin seed password (12+ chars) |

### 10.2 Frontend environment (root `.env`, template `.env.example`)

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | Yes in split deployment | API origin or `/api/v1` base; default `/api/v1` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | No | Read by Docker Compose for the backend seed |

Never put secrets in `VITE_` variables; they are public in the browser
bundle. Never commit `.env` files.

## 11. Local Development

Prerequisites: Node.js 22+, Docker Desktop or Docker Engine with Compose.

### 11.1 Docker Compose full stack

```bash
cp backend/.env.example backend/.env
# Set JWT_SECRET in backend/.env
docker compose up -d
docker compose ps
```

Access:

- Frontend: `https://eco-cart-grocery-2.onrender.com/`
- API: `https://eco-cart-grocery-2.onrender.com/api/v1`
- Swagger: `https://eco-cart-grocery.onrender.com/api/docs`
- RabbitMQ management: `http://localhost:15672` (`ecocart` / `ecocart_local_only`)
- PostgreSQL: `127.0.0.1:5432`, DB `ecocart_dev`
- Redis: start with `docker compose --profile cache up -d redis`

Services: `postgres`, `rabbitmq`, `redis`, `backend`, `frontend`. All bind to
loopback. Compose credentials are local placeholders only.

### 11.2 Run without Docker

```bash
# Terminal 1 — database and broker
docker compose up -d postgres rabbitmq

# Terminal 2 — backend
cd backend
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
npm run db:seed
npm run start:dev

# Terminal 3 — frontend (repository root)
npm ci
npm run dev
```

For Neon, use a separate development branch and set `DATABASE_URL` (pooled)
and `DIRECT_URL` (unpooled). For schema changes, edit
`backend/prisma/schema.prisma` and create a reviewed migration with
`npm run prisma:migrate`; never use the application database as the shadow
database.

## 12. Testing

| Suite | Command | Scope |
|---|---|---|
| Backend unit tests | `cd backend && npm test -- --runInBand` | 143 tests across all modules; mocks external services |
| Backend integration/E2E | `cd backend && npm run test:integration` | 88 API-level tests against real PostgreSQL; includes customer and admin journeys; no browser tests |
| Frontend lint | `npm run lint` | ESLint; informational |
| Backend build | `cd backend && npm run build` | Nest build |
| Frontend build | `npm run build` | Vite production build |

The integration suite needs `DATABASE_URL` and `DIRECT_URL` pointing to a
test/dev PostgreSQL database, with migrations applied. It uses supertest
against the Nest app. Set `REDIS_ENABLED=false`, `RABBITMQ_ENABLED=false`,
`OUTBOX_PROCESSOR_ENABLED=false`, `CHAPA_ENV=mock`, and a test `JWT_SECRET`.
Brevo is never called in tests. The integration Jest config is
`backend/test/jest-integration.json`; unit tests exclude
`*.integration.spec.ts` and `*.e2e.spec.ts`.

Known test status: 143 unit tests and 88 integration/E2E tests were reported
passing. The frontend bundle is about 1.04 MB without code splitting. ESLint
reports `react-hooks/set-state-in-effect` errors in `admin.jsx` and
`admin-panels.jsx`. CI treats lint as informational.

## 13. CI/CD and Deployment

### 13.1 CI (`.github/workflows/ci.yml`)

Runs on pushes and pull requests to `main`:

1. **backend**: install, Prisma generate, lint (informational), build, unit
   tests.
2. **integration**: PostgreSQL service, migrate, seed, integration/contract
   tests with mock payment and outbox processor off.
3. **frontend**: install, lint (informational), build.
4. **docker**: build backend and frontend images, validate Compose config.

### 13.2 Deploy (`.github/workflows/deploy.yml`)

After a successful CI run on `main`, or by manual dispatch, the workflow posts
to `RENDER_BACKEND_DEPLOY_HOOK` and `RENDER_FRONTEND_DEPLOY_HOOK`. Unset hooks
are skipped. Required secrets: `RENDER_BACKEND_DEPLOY_HOOK`,
`RENDER_FRONTEND_DEPLOY_HOOK`.

### 13.3 Split deployment settings

- Frontend (Render static site or Vercel): set `VITE_API_BASE_URL` to the
  backend public URL. Add the SPA rewrite `/*` → `/index.html`
  (`render.yaml` or the dashboard; `_redirects` is not reliable on Render).
- Backend (Render web service): set `NODE_ENV=production`, `DATABASE_URL`,
  `DIRECT_URL`, `JWT_SECRET`, `FRONTEND_URL` (exact frontend origin for CORS),
  `PORT`, and the Chapa variables. Set `CHAPA_ENV=chapa` for real payments;
  `CHAPA_ENV=mock` is rejected in production. Set Redis/RabbitMQ URLs only if
  those services are used.
- Keep secrets in the hosting provider's secret manager, never in Git.
- Run `npm run prisma:migrate:deploy` before releasing code that needs a new
  schema. The development seed refuses production.
- If the frontend calls the backend directly, `FRONTEND_URL` must match the
  frontend origin exactly.

Render troubleshooting notes:

- `nginx: [emerg] host not found in upstream "backend"` means the frontend
  container expects a compose service name; on Render deploy the frontend as a
  static site, not the compose nginx image.
- The backend root `/` returns `Cannot GET /`; check `/api/v1/health` instead.
- Apply the Render static-site rewrite before testing deep links such as
  `/account` or `/admin/reports`.

### 13.4 Payment deployment checklist

1. Set `CHAPA_ENV=chapa`, `CHAPA_MODE=test` (or `live`), secret key, webhook
   secret, base URL, callback URL, and return URL.
2. Register the webhook in the Chapa dashboard:
   `POST https://<backend>/api/v1/payments/chapa/webhook`.
3. Confirm the Chapa account and test dashboard enable local payment methods.
4. Use v2 test numbers with international format (`251…`).
5. Verify the hosted page shows the Ethiopia flag and local methods, then
   complete a test payment and check `POST /payments/:ref/verify`.

## 14. Security Notes

- Passwords use bcrypt cost 12. Only public user fields are returned.
- Verification tokens: raw token only in the email; SHA-256 hash in the DB;
  24-hour expiry; single use.
- JWT guards fail closed. Admin routes check the role. Orders use the token
  identity in production; legacy headers are disabled there.
- Checkout totals, stock, and payment status are server-controlled. Clients
  cannot set amounts, outcomes, or transaction status. Card numbers and CVV
  are never accepted or stored.
- Chapa webhook signatures are validated against the raw body; the server
  verifies every payment with Chapa.
- Deletes use transactions and restrictive foreign keys to keep orders and
  payments consistent.
- `.env` files are ignored; Compose credentials are local-only placeholders.
- Before public launch: add rate limits, a database-aware readiness check,
  scheduled reservation expiry, monitoring, backups, and a review of privacy
  and retention rules.

## 15. Known Limitations and Open Items

- Payment defaults to mock mode; real Chapa needs credentials, HTTPS callback
  and return URLs, webhook registration, and dashboard method enablement.
- Real Brevo delivery has not been verified locally; without keys, email is
  logged as `[MOCK EMAIL]`.
- Lazy reservation expiry does not cover a customer who never returns and no
  new checkout starts; a scheduled expiry job is still needed.
- The frontend bundle is large and not code-split.
- Demo sessions lack a backend token and cannot use protected pages.
- Stale local sessions can cause `Invalid or expired access token`; log out,
  clear `ecocart.session`, and log in again after checking `JWT_SECRET`.
- ESLint hook warnings/errors remain in two admin files.
- Redis and RabbitMQ are optional; tests run without them.

## 16. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Invalid or expired access token` | Stale session or changed `JWT_SECRET`; clear `ecocart.session` and log in again |
| Cart error `P2002` on `Cart.userId` | Fixed in `cart.service.ts` by fetching the existing cart on conflict |
| Chapa "payment method is not enabled for this country" | Local phone format; backend now sends `251…`; also enable methods in the Chapa dashboard |
| Chapa hosted page shows only "Test Bank Payment" | Phone was in local format or test methods are disabled |
| Seed did not create admin | Both `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (12+ chars) must be set; email must not belong to a customer |
| Frontend deep link 404 on Render | Add `/*` → `/index.html` rewrite in dashboard or `render.yaml` |
| `Cannot GET /` on backend | Use `/api/v1/health` or `/api/docs` |
| Port 5173 in use | Stop the process holding the port |
| Integration tests fail to connect | Check `DATABASE_URL` and `DIRECT_URL` and apply migrations |

## 17. Documentation Index

- `docs/project-documentation.md` — this full project reference.
- `docs/project-overview.md` — short overview and quick start.
- `docs/component-architecture.md` — component definitions, interfaces,
  composition, reused third-party components, dependency matrix, Mermaid UML.
- `docs/database-design.md` — ER diagram, tables, enums, indexes, constraints,
  migrations, seed.
- `docs/docker-deployment.md` — Docker Compose guide, services, volumes,
  health checks, troubleshooting.
- `docs/order-notifications-sales-reports.md` — notification, outbox, reports,
  filters, PDF/Excel details.
- `docs/requirements-traceability.md` — requirement-to-implementation matrix.
- `docs/diagrams/` — component and ER diagrams in Mermaid, SVG, and PNG.
- `backend/docs/payments-chapa.md` — Chapa adapter details and references.
- `contracts/asyncapi.yaml` — catalogue event contract.
- `README.md` — quick start and teammate onboarding.
