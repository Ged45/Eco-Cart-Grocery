# Eco-Cart Grocery

Eco-Cart is a grocery-shopping application with a React/Vite frontend and a
NestJS API foundation.

- Frontend demo: https://eco-cart-grocery.vercel.app/
- Frontend: React, Vite, JavaScript/JSX, Tailwind CSS
- Backend: NestJS, TypeScript, Prisma ORM 6
- Development database: PostgreSQL on Neon; local PostgreSQL is also available
  through Docker Compose
- check site: https://eco-cart-grocery-2.onrender.com/

API docs:https://eco-cart-grocery.onrender.com/api/docs

## Current status

- The frontend is integrated with the backend API. It uses `VITE_API_BASE_URL`
  and falls back to demo catalogue data when the API is unreachable.
- The backend provides auth (register, email verification, login, refresh,
  profile, admin user management), product catalogue with search, cart,
  checkout with mock sandbox payment, orders, notifications, and sales reports.
  The health endpoint is at `/api/v1/health` and Swagger docs at `/api/docs`.
- Roles: CUSTOMER and ADMIN. Admin routes are separate from the storefront.
- The Prisma schema uses PostgreSQL. Migrations are in
  `backend/prisma/migrations/`. The seed script is idempotent and runs on
  backend container startup; it refuses to run in production.
- Docker Compose runs PostgreSQL, RabbitMQ, Redis, backend, and frontend.
  Credentials in `docker-compose.yml` are local development placeholders.
- Tests: 143 backend unit tests and 88 integration/e2e tests pass. Frontend
  and backend builds pass. CI runs in `.github/workflows/ci.yml`.
- Deployment: `.github/workflows/deploy.yml` triggers Render (and optional
  Vercel) deploys after CI on `main`.

## Getting started

### Frontend

From the repository root:

```powershell
npm ci
npm run dev
```

The frontend runs on the Vite development server. To build it:

```powershell
npm run build
```

### Backend

Open a second terminal and enter `backend/`:

```powershell
cd backend
npm ci
npm run start:dev
```

Before starting the API, create `backend/.env` from `backend/.env.example`.
Use either local database settings or your own Neon development branch and
credentials. Generate a unique local `JWT_SECRET`. Never commit `.env` files
or paste credentials into source code, issues, or chat.

### Local database and message broker

From the repository root, start the local PostgreSQL and RabbitMQ services:

```powershell
docker compose up -d postgres rabbitmq
```

Then from `backend/`, generate the Prisma client, apply migrations, seed the
development catalogue, and start the API:

```powershell
npm run prisma:generate
npm run prisma:migrate:deploy
npm run db:seed
npm run start:dev
```

Optional local Redis:

```powershell
docker compose --profile cache up -d redis
```

The API base path is `http://localhost:3000/api/v1`; the current health
endpoint is `http://localhost:3000/api/v1/health`. The health route currently
reports process status only; it does not verify database or broker readiness.

### Frontend cart and checkout API

Set `VITE_API_BASE_URL` to the backend origin or its `/api/v1` base. The
frontend adds `/api/v1` only when it is not already present. Protected
requests send a Bearer token only after the auth provider calls
`login(userData, accessToken)` with the JWT returned by the authentication
service. The current demo login does not issue a JWT, so cart and checkout
requests stay unavailable rather than bypassing authentication. Product IDs
sent to the cart API must be the catalogue's stable UUIDs; local demo product
IDs are not valid backend product IDs.

## Teammate onboarding

1. Get access to the repository and, if using Neon, ask the project admin for
   Neon project access. Do not share the database owner credentials.
2. Prefer a separate Neon branch and database role for each developer. Set
   the pooled application connection in `DATABASE_URL` and its matching
   unpooled migration connection in `DIRECT_URL` in the developer's ignored
   `backend/.env`.
3. Clone the repository and follow the frontend/backend setup above.
4. From `backend/`, run `npm run prisma:generate`,
   `npm run prisma:migrate:deploy`, and `npm run db:seed` for a new development
   branch. The seed is safe to rerun in development and runs automatically when
   the backend container starts under Docker Compose; it is disabled in
   production.
5. Work on a feature branch and submit a pull request. Coordinate schema
   changes with the team; commit Prisma schema and migration files, never
   local environment files or credentials.

For schema changes on a development branch, edit `backend/prisma/schema.prisma`
and create a reviewed migration with `npm run prisma:migrate`. Keep the
generated SQL in version control. `prisma migrate dev` may require a separate
disposable shadow database; never configure the application database as the
shadow database.

### Message to send the team

> Hi team, Eco-Cart now has a working React/Vite frontend integrated with a
> NestJS API: auth with email verification, product catalogue with search,
> cart, checkout with mock sandbox payment, orders, notifications, and admin
> reports. The database is PostgreSQL via Prisma with migrations and an
> idempotent seed. Please clone the repo and follow the README setup. Use your
> own ignored `.env`; never commit or post database passwords or JWT secrets.
> Tests: 143 unit + 88 integration/e2e. Coordinate schema changes through
> migrations and pull requests.

## Testing

From the repository root:

```powershell
npm run lint
npm run build
```

From `backend/`:

```powershell
npm test -- --runInBand
npm run build
```

## Production hosting plan

The existing Vercel URL is a frontend demo; it does not mean the backend and
commerce flows are production-ready. A reasonable eventual deployment layout
is:

1. Host the static frontend on Vercel or another static frontend host.
2. Host the NestJS API on a managed Node.js/container service that supports
   `npm run build` and `npm run start:prod`.
3. Create a separate Neon production project/database. Keep development,
   staging, and production credentials and data isolated.
4. Use managed RabbitMQ/Redis only if the implemented features require them.
   Do not expose the local Docker Compose services as production services.
5. Use HTTPS and configure the frontend API URL and the API's exact
   `FRONTEND_URL` origin.

Before launch, implement and test the API contracts and frontend integration;
authentication and authorization; input validation and rate limits; secure
payment-provider callbacks and idempotency; transactional stock reservation;
email handling; and a database-aware readiness check. Review privacy,
retention, backups/restore, monitoring, error reporting, and rollback plans.

For deployment, store secrets in the hosting provider's secret manager, not
in Git. Configure `DATABASE_URL` with the pooled application role and use an
unpooled migration URL for a controlled deployment job. Run
`npm run prisma:migrate:deploy` before releasing code that depends on a new
schema. Do not run the development catalogue seed in production; the seed
explicitly refuses `NODE_ENV=production`. Set production values for
`NODE_ENV`, `PORT`, `JWT_SECRET`, `FRONTEND_URL`, and the database URLs. Add
payment/email credentials only after those integrations are implemented.

## Project files

- `src/`: frontend
- `backend/`: NestJS API, Prisma schema, migrations, and seed
- `docker-compose.yml`: local development services
- `output/shared-development-kit/`: supplementary development templates
- `docs/order-notifications-sales-reports.md`: order notifications, sales
  reports, filtering, and PDF/Excel export implementation notes
