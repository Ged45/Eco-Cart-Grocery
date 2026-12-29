# Chapa checkout integration

The checkout integration uses the existing `Order`, `OrderItem`,
`PaymentTransaction`, `OutboxEvent`, `Cart`, and `Product` models. It does not
add or alter Prisma tables or migrations. KAN-4 and KAN-5 implementation
modules are not present in this repository; `CheckoutOrderPort` is an explicit
integration seam backed by a Prisma adapter, not a claim that those teammate
modules have been integrated.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `CHAPA_ENV` | Yes | `mock` (default for local development) or `chapa` |
| `CHAPA_MODE` | Live adapter | Chapa webhook mode: `test` or `live`; required in production |
| `CHAPA_SECRET_KEY` | Live adapter | Server-side Chapa API key |
| `CHAPA_WEBHOOK_SECRET` | Live adapter | HMAC-SHA256 webhook signing secret |
| `CHAPA_BASE_URL` | Live adapter | HTTPS API origin, normally `https://api.chapa.global` |
| `CHAPA_CALLBACK_URL` | Live adapter | HTTPS callback value sent during hosted-checkout initialization (normally the backend `/api/v1/payments/chapa/webhook`) |
| `CHAPA_RETURN_URL` | Live adapter | HTTPS customer return URL on the frontend, normally `https://<frontend-host>/checkout/return` |

Never put these credentials in frontend configuration, logs, source control, or
the checkout request. `CHAPA_ENV=mock` is rejected when `NODE_ENV=production`.
Chapa must be enabled only after a merchant account is configured to accept
USD. Keep secrets in the deployment's secret manager.

Chapa's v2 documentation says `callback_url` is accepted but is not called by
Chapa. Configure the webhook endpoint separately in the Chapa dashboard:
`POST /api/v1/payments/chapa/webhook`. The endpoint requires the exact raw
request body and a valid `x-chapa-signature`; Nest is configured to preserve
the raw body. The webhook event's status is ignored. The server independently
calls Chapa's verification API before confirming success; expiration handling
uses the Chapa cancellation endpoint and will not release inventory while the
provider still reports a pending payment.

## Checkout request

`POST /api/v1/checkout` requires authentication and an `Idempotency-Key`
header. The authenticated user ID comes from the verified JWT guard; request
DTO validation rejects unknown fields.

```json
{
  "shippingAddress": {
    "fullName": "Customer Name",
    "email": "customer@example.com",
    "phone": "+251 911 123 456",
    "address": "Example address",
    "city": "Addis Ababa",
    "region": "Addis Ababa",
    "postalCode": "1000",
    "country": "Ethiopia"
  },
  "payment": {
    "provider": "chapa",
    "currency": "USD",
    "customer": {
      "email": "customer@example.com",
      "firstName": "Customer",
      "lastName": "Name",
      "phoneNumber": "+251 911 123 456"
    }
  }
}
```

The client cannot set amount, totals, provider outcome, transaction status, or
reservation state. Card numbers and CVV are not accepted or stored. The
server calculates totals in integer cents from the current catalogue prices,
reserves stock conditionally, snapshots the order lines, and creates the
pending payment attempt and `checkout.payment_pending` outbox event in one
serializable database transaction. A concurrent checkout with another key is
rejected while the customer's reservation is active.

The gateway call runs after the transaction commits. The server sends a
server-generated merchant reference, stored amount/currency/customer details,
and the stable `PaymentTransaction.attemptKey` as Chapa's `Idempotency-Key`.
The persisted checkout URL is recorded as `checkout.payment_initialized` so
an identical client retry can return the same URL. If initialization times out
before the URL is saved, a retry uses the same provider key and reference.
This event is an internal persistence record because its URL is customer
scoped; an outbox publisher must not publish its payload to general consumers.

The response includes the order confirmation and `payment.checkoutUrl`.
`CHAPA_ENV=mock` returns a mock URL and keeps payment pending by default; test
fixtures can supply deterministic mock outcomes in unit tests. The browser
cannot choose a mock outcome.

## Verification and state transitions

After hosted checkout, the authenticated order owner may call:

```text
POST /api/v1/payments/:merchantReference/verify
```

The server calls `GET /v2/payments/{merchantReference}/verify` and requires
the verified `merchant_reference`, integer-cent amount, and currency to match
the stored attempt. A verified success changes payment to `SUCCEEDED` and
order to `CONFIRMED`; the matching purchased cart quantities are then cleared.
A verified failure changes payment to `FAILED`, order to `CANCELLED`, and
releases reserved product stock. All related changes and the corresponding
outbox event share one database transaction. Conditional order updates using
`stockReleasedAt IS NULL` make stock restoration and failure/expiry outbox
creation idempotent.

Pending results leave the order, payment, stock reservation, and cart
unchanged. Reservations expire after 15 minutes. Before releasing an expired
reservation, the server asks Chapa to cancel its hosted link; if cancellation
is unavailable or Chapa still reports pending, the reservation remains held
for a later retry. A cancellation/failed result releases stock exactly once.
If cancellation reports success while stock is still reserved, the order is
confirmed instead. The Orders integration still needs a scheduled expiry
worker that invokes this coordinator: lazy cleanup does not guarantee
expiration when a customer never returns or no new checkout arrives. The
outbox records events transactionally, but the shared outbox publisher/
consumer is not implemented here.

Signed webhook signals are treated like a prompt to run the same server-side
verification path, not as payment proof. Duplicate and out-of-order signals
are harmless after a terminal state because the transactional state guards
make subsequent attempts no-ops.

## Integration status and official references

- **Auth:** JWT strategy is absent locally; `JwtAuthGuard` fails closed. Auth
  must populate the verified customer ID before checkout/payment-owner routes
  can be enabled.
- **Orders (KAN-4):** integrate the typed port with the real Orders module,
  add scheduled reservation expiration, and connect the outbox publisher.
- **Payments (KAN-5):** provider code exists, but live credentials, HTTPS
  return/callback URLs, dashboard webhook registration, and confirmation that
  the merchant account accepts USD remain external setup tasks.
- No payment success, order state change, or inventory release should be
  represented as complete until these dependencies are connected and tested
  against the team modules and a Chapa sandbox account.

Official Chapa documentation:

- [Accept a payment](https://docs.chapa.global/docs/v2/integrations/accept-payment)
- [Verify a payment](https://docs.chapa.global/docs/v2/integrations/verify-payment)
- [Webhooks](https://docs.chapa.global/docs/v2/integrations/webhooks)
