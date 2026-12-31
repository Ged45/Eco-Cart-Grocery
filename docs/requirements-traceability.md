# Eco-Cart Grocery — Requirements Traceability Matrix

## Legend

- ✅ Implemented and tested
- ⚠️ Implemented, tests pending
- ❌ Not implemented

## Component Requirements

| # | Requirement | Component | Implementation Location | Test Evidence | Status |
|---|---|---|---|---|---|
| 1 | At least 5 identifiable components | All | backend/src/{auth,products,cart,orders,payments,notifications,reports}/ | Unit + integration tests | ✅ |
| 2 | Clear responsibility per component | All | Component modules | — | ✅ |
| 3 | Provided/required interfaces documented | All | docs/component-architecture.md | — | ✅ |
| 4 | UML component diagram (ball-and-socket) | — | docs/component-architecture.md | — | ✅ |
| 5 | OpenAPI documentation | Backend | backend/src/main.ts, SwaggerModule | — | ✅ |
| 6 | Reused third-party component | Prisma, PDFKit, ExcelJS, bcrypt | backend/package.json | — | ✅ |
| 7 | Reused component selection explained | — | docs/component-architecture.md §5 | — | ✅ |
| 8 | Composition style documented | — | docs/component-architecture.md §1 | — | ✅ |
| 9 | Separate Docker images | Backend, Frontend | backend/Dockerfile, Dockerfile | CI docker job | ✅ |
| 10 | Docker Compose | — | docker-compose.yml | CI validates | ✅ |
| 11 | Unit tests per component | All | backend/src/**/*.spec.ts | 143 tests pass | ✅ |
| 12 | Integration/contract test | Orders, Auth/Notif/Reports | backend/src/orders/orders.integration.spec.ts, backend/src/integration/component-flow.integration.spec.ts, backend/src/e2e/*.e2e.spec.ts | 88 tests pass | ✅ |

## Common Requirements

| # | Requirement | Implementation | Status |
|---|---|---|---|
| 13 | Authentication + 2 roles | AuthModule (CUSTOMER, ADMIN) | ✅ |
| 14 | Reusable notification component | NotificationsModule | ✅ |
| 15 | Reusable report management | ReportsModule | ✅ |
| 16 | Payment adapter (mock/sandbox) | PaymentsModule (mock-chapa) | ✅ |
| 17 | No real-money transactions | CHAPA_ENV=mock default | ✅ |

## E-Commerce Functionality

| # | Requirement | Implementation | Status |
|---|---|---|---|
| 18 | Product catalogue with search | ProductsModule, frontend pages | ✅ |
| 19 | Shopping cart and checkout | CartModule, CheckoutModule | ✅ |
| 20 | Sandbox payment | PaymentsModule | ✅ |
| 21 | Order-status notifications | NotificationsModule, outbox | ✅ |
| 22 | Sales reports | ReportsModule (PDF, Excel) | ✅ |

## Database Requirements

| # | Requirement | Implementation | Status |
|---|---|---|---|
| 23 | Normalized PostgreSQL schema | backend/prisma/schema.prisma | ✅ |
| 24 | Proper PKs, FKs, constraints | Prisma schema | ✅ |
| 25 | Indexes | Prisma schema @@index | ✅ |
| 26 | Timestamps | createdAt, updatedAt fields | ✅ |
| 27 | ER diagram | docs/database-design.md | ✅ |
| 28 | Migrations | backend/prisma/migrations/ | ✅ |
| 29 | Seed script | backend/prisma/seed.ts | ✅ |

## Frontend Requirements

| # | Requirement | Implementation | Status |
|---|---|---|---|
| 30 | Customer registration/login | src/pages/login.jsx, signup.jsx | ✅ |
| 31 | Browse products | src/pages/home-shop.jsx, categories.jsx | ✅ |
| 32 | Search and filter | src/pages/home-shop.jsx | ✅ |
| 33 | Product details | src/pages/product-detail.jsx | ✅ |
| 34 | Manage cart | src/pages/cart.jsx, CartDrawer | ✅ |
| 35 | Checkout | src/pages/checkout.jsx | ✅ |
| 36 | Mock payment | src/pages/checkout.jsx | ✅ |
| 37 | Order history | src/pages/account.jsx | ✅ |
| 38 | Track order status | src/pages/account.jsx | ✅ |
| 39 | View notifications | src/components/NotificationList.jsx | ✅ |
| 40 | Manage profile | src/pages/account.jsx | ✅ |
| 41 | Admin login | src/pages/login.jsx | ✅ |
| 42 | Admin dashboard | src/pages/admin.jsx | ✅ |
| 43 | Product management | src/pages/admin.jsx | ✅ |
| 44 | Order management | src/pages/admin.jsx | ✅ |
| 45 | Payment overview | src/pages/admin-panels.jsx | ✅ |
| 46 | Sales reports | src/pages/admin-reports.jsx | ✅ |
| 47 | PDF/Excel export | src/api/reports.js | ✅ |

## Testing Requirements

| # | Requirement | Test File | Status |
|---|---|---|---|
| 48 | Customer registration/login | component-flow.integration.spec.ts | ✅ |
| 49 | Product retrieval | catalogue.contract.spec.ts | ✅ |
| 50 | Add to cart | cart.service.spec.ts | ✅ |
| 51 | Checkout and order creation | checkout.service.spec.ts, orders.integration.spec.ts | ✅ |
| 52 | Successful sandbox payment | payment.service.spec.ts | ✅ |
| 53 | Failed sandbox payment | payment.service.spec.ts | ✅ |
| 54 | Order-status notification | notifications.service.spec.ts | ✅ |
| 55 | Sales report generation | reports.service.spec.ts, exports.spec.ts | ✅ |

## Infrastructure Requirements

| # | Requirement | Implementation | Status |
|---|---|---|---|
| 56 | Dockerfiles (separate) | backend/Dockerfile, Dockerfile | ✅ |
| 57 | PostgreSQL container | docker-compose.yml | ✅ |
| 58 | Redis container | docker-compose.yml | ✅ |
| 59 | RabbitMQ container | docker-compose.yml | ✅ |
| 60 | Frontend container | docker-compose.yml | ✅ |
| 61 | Persistent volumes | docker-compose.yml | ✅ |
| 62 | Health checks | docker-compose.yml | ✅ |
| 63 | GitHub Actions CI | .github/workflows/ci.yml | ✅ |
| 64 | .env.example | backend/.env.example, .env.example | ✅ |
| 65 | No committed secrets | .gitignore | ✅ |

## Test Results Summary

| Suite | Tests | Status |
|---|---|---|
| Backend unit tests | 143 | ✅ All pass |
| Backend integration tests | 88 | ✅ All pass |
| Frontend build | — | ✅ Success |
| Backend build | — | ✅ Success |
| Docker Compose validation | — | ✅ Success |
