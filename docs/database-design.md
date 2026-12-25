# Eco-Cart Grocery — Database Design

## 1. Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    User ||--o| Cart : owns
    User ||--o{ Order : places
    User ||--o{ Notification : receives
    Category ||--o{ Product : contains
    Cart ||--o{ CartItem : has
    Product ||--o{ CartItem : referenced
    Product ||--o{ OrderItem : referenced
    Order ||--o{ OrderItem : contains
    Order ||--o{ PaymentTransaction : has
    Order ||--o{ OrderStatusHistory : tracks

    User {
        uuid id PK
        string fullName
        string email UK
        string phone
        string passwordHash
        enum role
        bool isActive
        datetime createdAt
        datetime updatedAt
    }
    Category {
        uuid id PK
        string slug UK
        string name
    }
    Product {
        uuid id PK
        string slug UK
        string legacyId UK
        string name
        string description
        uuid categoryId FK
        string unit
        string imageUrl
        bool organic
        int priceCents
        int stock
        bool isActive
        datetime createdAt
        datetime updatedAt
    }
    Cart {
        uuid id PK
        uuid userId FK UK
        datetime createdAt
        datetime updatedAt
    }
    CartItem {
        uuid id PK
        uuid cartId FK
        uuid productId FK
        int quantity
        datetime createdAt
        datetime updatedAt
    }
    Order {
        uuid id PK
        uuid userId FK
        enum status
        string currency
        int subtotalCents
        int shippingCents
        int taxCents
        int totalCents
        json shippingAddress
        string idempotencyKey UK
        string requestHash
        datetime reservationExpiresAt
        datetime stockReleasedAt
        datetime createdAt
        datetime updatedAt
    }
    OrderItem {
        uuid id PK
        uuid orderId FK
        uuid productId FK
        string productName
        string unit
        int unitPriceCents
        int quantity
    }
    PaymentTransaction {
        uuid id PK
        uuid orderId FK
        string attemptKey UK
        string provider
        string providerRef UK
        enum status
        int amountCents
        string currency
        datetime createdAt
        datetime updatedAt
    }
    OrderStatusHistory {
        uuid id PK
        uuid orderId FK
        enum fromStatus
        enum toStatus
        string changedBy
        string note
        datetime createdAt
    }
    Notification {
        uuid id PK
        uuid userId FK
        uuid eventId UK
        string message
        datetime readAt
        datetime createdAt
    }
    OutboxEvent {
        uuid id PK
        string type
        int version
        json payload
        enum status
        int attempts
        datetime availableAt
        datetime publishedAt
        datetime createdAt
    }
```

## 2. Tables and Relationships

| Table | Description | Primary Key | Foreign Keys |
|---|---|---|---|
| User | Customer and admin accounts | id (UUID) | — |
| Category | Product categories | id (UUID) | — |
| Product | Grocery products | id (UUID) | categoryId → Category |
| Cart | One cart per user | id (UUID) | userId → User (unique) |
| CartItem | Items in a cart | id (UUID) | cartId → Cart, productId → Product |
| Order | Customer orders | id (UUID) | userId → User |
| OrderItem | Line items in an order | id (UUID) | orderId → Order, productId → Product |
| PaymentTransaction | Payment attempts | id (UUID) | orderId → Order |
| OrderStatusHistory | Status change audit trail | id (UUID) | orderId → Order |
| Notification | In-app notifications | id (UUID) | userId → User |
| OutboxEvent | Async event outbox | id (UUID) | — |

## 3. Enums

| Enum | Values |
|---|---|
| Role | CUSTOMER, ADMIN |
| OrderStatus | PENDING_PAYMENT, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, CANCELLED, EXPIRED |
| PaymentStatus | PENDING, SUCCEEDED, FAILED |
| OutboxStatus | PENDING, PUBLISHED |

## 4. Indexes

| Table | Index | Purpose |
|---|---|---|
| Product | (categoryId, isActive) | Filter products by category and availability |
| CartItem | (productId) | Find cart items by product |
| Order | (userId, createdAt) | User order history pagination |
| OrderItem | (orderId), (productId) | Order detail and product sales |
| PaymentTransaction | (orderId) | Payment lookup by order |
| OrderStatusHistory | (orderId, createdAt) | Status timeline |
| Notification | (userId, createdAt) | User notification list |
| OutboxEvent | (status, availableAt) | Outbox polling |

## 5. Constraints

- `User.email` is unique.
- `Product.slug` and `Product.legacyId` are unique.
- `Category.slug` is unique.
- `Cart.userId` is unique (one cart per user).
- `CartItem` has unique (cartId, productId).
- `Order` has unique (userId, idempotencyKey).
- `PaymentTransaction.attemptKey` and `providerRef` are unique.
- `Notification` has unique (userId, eventId).

## 6. Migrations

Migrations are stored in `backend/prisma/migrations/`:

- `0_init` — baseline schema.
- `20261225000000_auth_phone_order_history` — adds phone to User, order history fields.

Run migrations with:

```bash
cd backend
npx prisma migrate deploy
```

## 7. Seed Data

Seed script: `backend/prisma/seed.ts`

- Loads 25+ products from `backend/prisma/products.seed.json`.
- Creates categories automatically.
- Optional admin user via `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` env vars.

Run seed:

```bash
cd backend
npm run db:seed
```
