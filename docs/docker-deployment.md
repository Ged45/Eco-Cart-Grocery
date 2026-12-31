# Eco-Cart Grocery — Docker Deployment Guide

## 1. Prerequisites

- Docker Desktop (or Docker Engine + Compose plugin)
- Node.js 22+ (for local development without Docker)

## 2. Quick Start with Docker Compose

```bash
# 1. Copy environment template
cp backend/.env.example backend/.env

# 2. Set a JWT secret (required)
# Edit backend/.env and set JWT_SECRET to a random string (32+ chars)

# 3. Start the full stack
docker compose up -d

# 4. Check service health
docker compose ps

# 5. Access the application
# Frontend: http://localhost:5173
# Backend API: http://localhost:3000/api/v1
# Swagger UI: http://localhost:3000/api/docs
# RabbitMQ Management: http://localhost:15672 (user: ecocart, pass: ecocart_local_only)
```

When the backend container starts, it applies migrations and runs the
development seed (`npm run prisma:seed`). The seed is idempotent: it inserts
missing categories and products and leaves existing rows unchanged. The admin
user is created only when `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are set
in the root `.env` file (the file Docker Compose reads for `${...}` values).

## 3. Services

| Service | Image | Port (host) | Purpose |
|---|---|---|---|
| postgres | postgres:16-alpine | 5432 | PostgreSQL database |
| rabbitmq | rabbitmq:4-management-alpine | 5672, 15672 | Message broker |
| redis | redis:7-alpine | 6379 | Cache (optional) |
| backend | Custom (backend/Dockerfile) | 3000 | NestJS API |
| frontend | Custom (Dockerfile) | 5173 | React SPA (nginx) |

## 4. Environment Variables

All environment variables are documented in `backend/.env.example`. Key variables:

| Variable | Required | Default | Description |
|---|---|---|---|
| DATABASE_URL | Yes | — | PostgreSQL connection string |
| DIRECT_URL | Yes | — | Direct PostgreSQL connection (for migrations) |
| JWT_SECRET | Yes | — | Secret for JWT signing (min 32 chars) |
| JWT_EXPIRES_IN | No | 15m | Access token expiry |
| JWT_REFRESH_EXPIRES_IN | No | 7d | Refresh token expiry |
| CHAPA_ENV | No | mock | Payment provider (mock/chapa) |
| REDIS_URL | No | — | Redis connection string |
| RABBITMQ_URL | No | — | RabbitMQ connection string |
| BREVO_API_KEY | No | — | Brevo email API key |
| SEED_ADMIN_EMAIL | No | — | Admin seed email |
| SEED_ADMIN_PASSWORD | No | — | Admin seed password (min 12 chars) |

## 5. Dockerfiles

### Backend (`backend/Dockerfile`)

Multi-stage build:
1. Install dependencies.
2. Generate Prisma client.
3. Build TypeScript.
4. Runtime image that applies migrations, runs the idempotent seed, then starts the API.

### Frontend (`Dockerfile`)

Multi-stage build:
1. Install dependencies.
2. Build Vite production bundle.
3. Serve with nginx.

## 6. Persistent Volumes

| Volume | Purpose |
|---|---|
| postgres_data | Database files |
| rabbitmq_data | Message broker data |
| redis_data | Cache data |

## 7. Health Checks

All services have health checks configured in `docker-compose.yml`. The backend health check hits `/api/v1/health`.

## 8. Stopping and Cleaning Up

```bash
# Stop all services
docker compose down

# Stop and remove volumes (deletes all data)
docker compose down -v

# Rebuild images
docker compose build --no-cache
```

## 9. Troubleshooting

| Issue | Solution |
|---|---|
| Port 5432 already in use | Stop local PostgreSQL or change port mapping |
| Backend fails to connect to DB | Ensure postgres service is healthy: `docker compose ps` |
| Migrations not applied | Run `docker compose exec backend npx prisma migrate deploy` |
| Seed data missing | Check `docker compose logs backend` for `Seed complete` or a seed warning. You can also run `docker compose exec backend npm run db:seed` (safe to rerun) |
