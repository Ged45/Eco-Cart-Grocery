# Eco-Cart Grocery Platform — Project Overview

## 1. Project Identification

| Field | Value |
|---|---|
| Project Name | Eco-Cart Grocery Platform |
| Course | Software Component Design (SWEG5107) |
| Institution | Addis Ababa Science and Technology University (AASTU) |
| Project Type | Fifth-Year Software Engineering Group Project |
| GitHub Repository | https://github.com/Ged45/Eco-Cart-Grocery.git |

## 2. Purpose

Eco-Cart Grocery is a component-based e-commerce platform for grocery shopping. It preserves an existing React frontend and adds a NestJS backend with PostgreSQL, Redis, RabbitMQ, and Docker deployment. The system supports customer and admin roles, product browsing, cart and checkout, sandbox payment, order tracking, notifications, and sales reports.

## 3. System Summary

The platform consists of seven software components:

1. **Authentication & User Management** — registration, login, JWT tokens, RBAC.
2. **Product Catalogue** — product CRUD, categories, search, filtering, pagination, stock.
3. **Cart & Checkout** — server-side cart, quantity updates, checkout submission.
4. **Order Management** — order creation, status tracking, history, admin management.
5. **Payment Adapter** — mock/sandbox payment with success, failure, and pending scenarios.
6. **Notification Service** — in-app and email notifications triggered by order events.
7. **Report Management** — sales, revenue, product, payment reports, PDF/Excel export.

## 4. Technology Stack

### Frontend

- React 19 + Vite
- Tailwind CSS
- React Router
- Recharts for dashboard charts

### Backend

- NestJS 11 + TypeScript
- Prisma ORM 6
- class-validator / class-transformer
- Swagger/OpenAPI

### Database

- PostgreSQL 16

### Infrastructure

- Redis 7 (caching, optional)
- RabbitMQ 4 (asynchronous events, optional)
- Docker and Docker Compose

### Testing

- Jest + Supertest
- 132 unit tests + 46 integration/contract tests

## 5. High-Level Architecture

The system uses a modular monolith backend (NestJS modules) with clear component boundaries. Each component owns its data and exposes REST interfaces. Asynchronous communication uses an outbox pattern with RabbitMQ. The frontend is a single-page React application that consumes the backend REST API.

## 6. Key Features

- Customer registration and login with JWT access and refresh tokens.
- Product browsing with search, category filter, and pagination.
- Server-side cart with stock validation and price calculation.
- Checkout with idempotency key to prevent duplicate submissions.
- Mock payment with success/failure/pending scenarios.
- Order status tracking with full status history.
- In-app notifications and email notifications via Brevo (mock in dev).
- Admin dashboard with sales reports, PDF and Excel export.
- Role-based access control (Customer vs Admin).

## 7. Documentation Index

- `docs/project-overview.md` — this file.
- `docs/component-architecture.md` — component definitions and interfaces.
- `docs/database-design.md` — ER diagram and schema documentation.
- `docs/docker-deployment.md` — Docker and Compose instructions.
- `docs/requirements-traceability.md` — requirements traceability matrix.
- `backend/docs/payments-chapa.md` — payment adapter documentation.
- `docs/order-notifications-sales-reports.md` — notification and report component docs.

## 8. Quick Start

### Prerequisites

- Node.js 22+
- Docker and Docker Compose

### Run with Docker Compose

```bash
cp backend/.env.example backend/.env
# Edit backend/.env and set JWT_SECRET
docker compose up -d
```

### Run locally (development)

```bash
# Terminal 1 — PostgreSQL (via Docker)
docker compose up -d postgres

# Terminal 2 — Backend
cd backend
npm install
npx prisma migrate deploy
npm run db:seed
npm run start:dev

# Terminal 3 — Frontend
npm install
npm run dev
```

### Run tests

```bash
cd backend
npm test -- --runInBand          # Unit tests
npm run test:integration          # Integration tests (requires PostgreSQL)
```

## 9. API Documentation

Swagger UI is available at `http://localhost:3000/api/docs` when the backend is running. The OpenAPI spec is exported via `npm run openapi:export` in the backend directory.

## 10. Limitations

- Payment uses a mock/sandbox provider (no real money).
- Email notifications use Brevo mock in development.
- Redis and RabbitMQ are optional and disabled by default in tests.
- The frontend bundle is large (~1 MB) and could benefit from code splitting.
