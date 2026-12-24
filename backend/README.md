# Eco-Cart API

NestJS API foundation for Eco-Cart. The API is not yet a production commerce
backend: product, authentication, cart, order, and payment endpoints remain
to be implemented. See the [repository README](../README.md) for teammate
onboarding and the production hosting plan.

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

`npm run db:seed` loads `.env`, is safe to rerun in development, and refuses
to run when `NODE_ENV=production`. The current development seed contains 20
products in 6 categories. Do not use it as a production data import.

Start the API in watch mode:

```powershell
npm run start:dev
```

The API prefix is `/api/v1`. The current health endpoint is
`GET /api/v1/health`; it only reports process status and is not yet a
database-readiness check.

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
