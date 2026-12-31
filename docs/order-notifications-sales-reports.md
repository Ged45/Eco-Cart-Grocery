# Order notifications, sales reports, filtering, and PDF/Excel exports

Implementation notes for the feature branch
`feature/order-notifications-sales-reports`. This document complements, and
does not replace, the repository README files and the shared development
guide PDF in `output/pdf/`.

## What was implemented

### Order lifecycle notifications

- Supported events (matching the existing `OrderStatus` enum; no new states
  were invented): `order.created`, `order.confirmed`, `order.processing`,
  `order.shipped`, `order.delivered`, `order.cancelled`.
- `POST /api/v1/orders` writes the order, its items, and the stock reservation
  in one Prisma transaction, and writes an `OutboxEvent` row in that same
  transaction. Emails therefore trigger only after the database write commits.
- `PATCH /api/v1/orders/:id/status` (admin only) publishes the matching status
  event through the same outbox row-in-transaction pattern.
- `OutboxProcessor` polls pending `OutboxEvent` rows every 5 seconds, marks
  them `PUBLISHED` on success, and retries failures with exponential back-off
  (10s doubling) up to 5 attempts. Order API responses are never blocked by
  email sending.
- Duplicate suppression: in-app `Notification` rows are written with
  `upsert` on the existing unique `(userId, eventId)` key, where `eventId`
  is the order id (creation) or `<orderId>-<STATUS>` (status changes).
- Emails are sent through Brevo's HTTP API
  (`POST https://api.brevo.com/v3/smtp/email`) using native `fetch`. When
  `BREVO_API_KEY` or `BREVO_SENDER_EMAIL` is not configured, the sender logs a
  `[MOCK EMAIL]` line instead of calling Brevo, so development and tests never
  send real email.
- Recipients: the order's customer only. Admin-facing alerts were not
  specified in the shared guide and were not invented.

### Sales reports (admin only)

All metrics come from live Prisma queries; nothing is mocked:

- Total orders, confirmed/active orders (CONFIRMED, PROCESSING, SHIPPED,
  DELIVERED), pending (PENDING_PAYMENT), and cancelled counts.
- Paid revenue and average order value are computed from
  `PaymentTransaction` rows with `status = 'SUCCEEDED'` only. Cancelled and
  unpaid orders never contribute to revenue.
- Sales over time groups succeeded payments by order creation day (UTC).
- Sales by product and by category aggregate `OrderItem` rows belonging to
  orders that have a succeeded payment, using the existing
  `Product → Category` relations.

### Report filtering

Backend filters (`startDate`, `endDate`, `status`, `userId`, `productId`,
`categoryId` where applicable) are composed into a single Prisma `where`
clause, so filters combine. Invalid ranges (`start > end`) return HTTP 400.
Dates are parsed with `new Date(...)` and compared/stored as UTC instants;
the dashboard and both exporters use the same parsing helper, so exported
figures match the dashboard for identical filter values. Order and
product-level listings are paginated (`page`, `limit`).

### PDF and Excel exports

- `GET /api/v1/reports/export/pdf` streams a PDFKit document with Eco-Cart
  branding (green banner), report title, generation timestamp, reporting
  period, applied filters, summary metrics, an order details table, and the
  financial total.
- `GET /api/v1/reports/export/excel` streams an ExcelJS workbook with a
  `Summary` sheet (metrics plus period/filters), an `Orders` sheet (order id,
  date, customer name/email, order status, payment status, subtotal, shipping,
  tax, total, product list, bold totals row), and a `Products` sheet (units
  sold and revenue per product).
- Both endpoints set `Content-Type`, `Content-Disposition`, and
  `Content-Length` with dated filenames, and require an ADMIN JWT.
- Export queries cap detail rows at 500 per request and reuse the dashboard
  aggregation services, keeping exports consistent and bounded for large
  datasets.

## API endpoints

All routes are prefixed with `/api/v1`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | none | Create a customer account |
| POST | `/auth/login` | none | Issue a JWT access token |
| POST | `/orders` | JWT | Place an order (idempotent via `idempotencyKey`) |
| GET | `/orders/my` | JWT | List the caller's orders (paginated) |
| GET | `/orders` | ADMIN | List all orders with filters (paginated) |
| GET | `/orders/:id` | JWT | Fetch one order (owner or admin) |
| PATCH | `/orders/:id/status` | ADMIN | Update order status and emit the event |
| GET | `/notifications` | JWT | List the caller's notifications (paginated) |
| PATCH | `/notifications/:id/read` | JWT | Mark one notification read |
| GET | `/reports/summary` | ADMIN | Sales summary with filters |
| GET | `/reports/sales-by-product` | ADMIN | Revenue by product (paginated) |
| GET | `/reports/sales-by-category` | ADMIN | Revenue by category |
| GET | `/reports/orders` | ADMIN | Detailed order records (paginated) |
| GET | `/reports/export/pdf` | ADMIN | Download the PDF report |
| GET | `/reports/export/excel` | ADMIN | Download the Excel report |

Swagger UI is served at `/api/docs` (mounted under the same origin as the
API, not under the `/api/v1` prefix).

## Environment variables

`backend/.env` (see `backend/.env.example`):

- `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`,
  `NODE_ENV`, `FRONTEND_URL`, `RABBITMQ_URL`, `REDIS_URL` — unchanged from
  the foundation.
- `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` — Brevo transactional email
  credentials from the Brevo console. The sender address must be verified in
  Brevo. While either value is empty, email sending is mocked and logged.
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` — optional development admin
  seed, unchanged. Provide both (password ≥ 12 chars) to create an ADMIN
  login for testing reports.

Frontend (root `.env` / `.env.local`):

- `VITE_API_BASE_URL` — API base URL, default `http://localhost:3000/api/v1`.

## Database

No schema changes were needed. The existing `0_init` migration already
provides `User`, `Order`, `OrderItem`, `PaymentTransaction`,
`Notification` (unique `(userId, eventId)`), and `OutboxEvent`. No new
migration was created, and the Neon development database was not reset or
modified destructively. Run `npm run prisma:generate` once after checkout so
the local Prisma client includes these models.

## Testing

From `backend/`:

```powershell
npm run prisma:generate
npm test -- --runInBand
npm run build
```

From the repository root:

```powershell
npm run lint
npm run build
```

Backend suites cover order event handling, outbox publishing inside the
order transaction, idempotency replay, stock reservation, Brevo sending via
mocked service boundaries, revenue/average-value calculations (paid-only),
combined filter `where` clauses, invalid date-range rejection, notification
persistence/duplication, PDF orchestration, and real Excel workbook
generation. Brevo is never called in tests.

## Manual verification

1. Start local services and the API:
   `docker compose up -d postgres rabbitmq`, then from `backend/` run
   `npm run prisma:migrate:deploy`, `npm run db:seed`, `npm start:dev`.
2. Seed or create an ADMIN user (`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`),
   register a customer through the UI, log in as each role.
3. Place an order as the customer (stock decrements; an `OutboxEvent` row
   appears). Leave Brevo vars empty and confirm the `[MOCK EMAIL]` log line.
4. As admin, call `PATCH /api/v1/orders/:id/status` with `CONFIRMED`,
   `SHIPPED`, `CANCELLED`; confirm the customer's notification bell shows one
   unread entry per event and that repeats do not duplicate rows.
5. Open `/admin/reports` as the admin; verify summary cards, charts, and the
   orders table; apply combined date/status filters and reset them; confirm
   empty and error states by stopping the API.
6. Download the PDF and Excel exports with filters applied and confirm the
   figures match the dashboard. Call a reports endpoint with a customer JWT
   and confirm HTTP 403.
