# Eco-Cart Grocery — Component Architecture

## 1. Composition Style

- **Hierarchical composition** for synchronous REST-based components (Auth → Products → Cart → Checkout → Orders).
- **Event-driven composition** for asynchronous workflows (OrderCreated → NotificationService via outbox pattern).

## 2. Integration Patterns

- **Direct integration** — REST API calls for synchronous operations (cart, checkout, payment verification).
- **Mediated integration** — Outbox pattern writes events to a database table; a background processor publishes to RabbitMQ.
- **Loose coupling** — Notification Service consumes events without direct dependency on Order Management internals.

## 3. Component Definitions

### Component 1: Authentication & User Management

| Field | Detail |
|---|---|
| Responsibility | Registration, login, JWT tokens, profile, RBAC |
| Data Ownership | User, Role |
| Provided Interfaces | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`, `GET /auth/users` |
| Required Interfaces | Prisma (User), JWT secret, bcrypt |
| Dependencies | PrismaModule, ConfigModule |
| Communication | Direct REST |
| Error Handling | 401 Unauthorized, 409 Conflict (duplicate), 400 Validation |
| Testing | auth.service.spec.ts, jwt-auth.guard.spec.ts |

### Component 2: Product Catalogue

| Field | Detail |
|---|---|
| Responsibility | Product CRUD, categories, search, filtering, pagination, stock |
| Data Ownership | Product, Category |
| Provided Interfaces | `GET /products`, `GET /products/:id`, `POST /products`, `PATCH /products/:id`, `DELETE /products/:id`, `GET /categories` |
| Required Interfaces | Prisma (Product, Category), Auth guards |
| Dependencies | PrismaModule, AuthModule |
| Communication | Direct REST |
| Error Handling | 404 Not Found, 403 Forbidden, 400 Validation |
| Testing | products.service.spec.ts, catalogue.contract.spec.ts |

### Component 3: Cart & Checkout

| Field | Detail |
|---|---|
| Responsibility | Server-side cart, quantity updates, checkout submission |
| Data Ownership | Cart, CartItem |
| Provided Interfaces | `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:id`, `DELETE /cart/items/:id`, `POST /checkout` |
| Required Interfaces | Product (stock check), Order (creation), Payment (initiation) |
| Dependencies | PrismaModule, ProductsModule, OrdersModule, PaymentsModule |
| Communication | Direct REST + internal service calls |
| Error Handling | 400 Validation, 409 Conflict (stock), 404 Not Found |
| Testing | cart.service.spec.ts, cart.controller.spec.ts, checkout.service.spec.ts |

### Component 4: Order Management

| Field | Detail |
|---|---|
| Responsibility | Order creation, status tracking, history, admin management |
| Data Ownership | Order, OrderItem, OrderStatusHistory |
| Provided Interfaces | `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `POST /orders/expire-pending`, `GET /admin/orders` |
| Required Interfaces | User (ownership), Payment (verification), Notification (events) |
| Dependencies | PrismaModule, AuthModule, PaymentsModule, NotificationsModule |
| Communication | Direct REST + outbox events |
| Error Handling | 404 Not Found, 409 Conflict (invalid transition), 403 Forbidden |
| Testing | orders.service.spec.ts, orders.integration.spec.ts |

### Component 5: Payment Adapter

| Field | Detail |
|---|---|
| Responsibility | Payment interface, initiation, verification, transaction history |
| Data Ownership | PaymentTransaction |
| Provided Interfaces | `POST /payments/initiate`, `POST /payments/verify`, `POST /payments/webhook` |
| Required Interfaces | Order (amount validation), Payment gateway (mock/Chapa) |
| Dependencies | PrismaModule, OrdersModule |
| Communication | Direct REST + adapter pattern |
| Error Handling | 400 Validation, 409 Conflict (duplicate), 502 Provider error |
| Testing | payment.service.spec.ts, mock-chapa.gateway.spec.ts, live-chapa.gateway.spec.ts |

### Component 6: Notification Service

| Field | Detail |
|---|---|
| Responsibility | In-app and email notifications, templates, history |
| Data Ownership | Notification, OutboxEvent |
| Provided Interfaces | `GET /notifications`, `PATCH /notifications/:id/read` |
| Required Interfaces | User (recipient), Email provider (Brevo), Outbox processor |
| Dependencies | PrismaModule, MessagingModule |
| Communication | Event-driven (outbox → RabbitMQ) |
| Error Handling | Retry on failure, dead-letter after max attempts |
| Testing | notifications.service.spec.ts |

### Component 7: Report Management

| Field | Detail |
|---|---|
| Responsibility | Sales reports, revenue, product performance, PDF/Excel export |
| Data Ownership | Read-only (aggregates from Order, PaymentTransaction, OrderItem) |
| Provided Interfaces | `GET /reports/summary`, `GET /reports/sales-by-product`, `GET /reports/sales-by-category`, `GET /reports/payments`, `GET /reports/orders`, `GET /reports/export/pdf`, `GET /reports/export/excel` |
| Required Interfaces | Prisma (read-only aggregates), Auth (admin-only) |
| Dependencies | PrismaModule, AuthModule |
| Communication | Direct REST |
| Error Handling | 400 Validation (date range), 403 Forbidden |
| Testing | reports.service.spec.ts, exports.spec.ts |

## 4. UML Component Diagram (Ball-and-Socket Notation)

```mermaid
graph TD
    subgraph Frontend
        FE[React Frontend]
    end

    subgraph Backend
        AUTH[Authentication & User Management]
        PROD[Product Catalogue]
        CART[Cart & Checkout]
        ORDER[Order Management]
        PAY[Payment Adapter]
        NOTIF[Notification Service]
        REPORT[Report Management]
    end

    subgraph Infrastructure
        DB[(PostgreSQL)]
        REDIS[(Redis)]
        MQ[RabbitMQ]
    end

    FE -->|REST| AUTH
    FE -->|REST| PROD
    FE -->|REST| CART
    FE -->|REST| ORDER
    FE -->|REST| PAY
    FE -->|REST| NOTIF
    FE -->|REST| REPORT

    CART -->|requires| PROD
    CART -->|requires| ORDER
    CART -->|requires| PAY
    ORDER -->|requires| PAY
    ORDER -->|publishes events| MQ
    NOTIF -->|consumes events| MQ
    REPORT -->|reads| DB

    AUTH -->|CRUD| DB
    PROD -->|CRUD| DB
    CART -->|CRUD| DB
    ORDER -->|CRUD| DB
    PAY -->|CRUD| DB
    NOTIF -->|CRUD| DB

    CART -.->|cache| REDIS
```

## 5. Reused Third-Party Components

| Component | Purpose | Why Selected | Alternatives |
|---|---|---|---|
| Prisma ORM | Database access, migrations, type-safe queries | Type-safe, migration support, PostgreSQL native | TypeORM, Sequelize, Drizzle |
| bcrypt | Password hashing | Industry standard, well-tested | Argon2, scrypt |
| PDFKit | PDF generation | Lightweight, no external deps | Puppeteer, jsPDF |
| ExcelJS | Excel export | Rich formatting, streaming | xlsx, SheetJS |
| Swagger/OpenAPI | API documentation | NestJS native, auto-generated | Redoc, Stoplight |
| Brevo | Email delivery | Free tier, REST API | SendGrid, Mailgun, Nodemailer+SMTP |
| Chapa | Payment gateway (mock) | Ethiopian market, sandbox mode | Stripe, PayPal |

## 6. Dependency Matrix

| Component | Depends On |
|---|---|
| Auth | Prisma |
| Product Catalogue | Prisma, Auth |
| Cart & Checkout | Prisma, Product, Order, Payment |
| Order Management | Prisma, Auth, Payment, Notification (events) |
| Payment Adapter | Prisma, Order, Gateway |
| Notification Service | Prisma, Messaging, Email provider |
| Report Management | Prisma, Auth |
