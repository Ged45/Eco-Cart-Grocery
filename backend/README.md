# Eco-Cart Grocery - Backend API

NestJS-based RESTful API for Eco-Cart Grocery application with authentication and user management.

## 🚀 Tech Stack

- **Framework:** NestJS
- **Language:** TypeScript
- **Database:** PostgreSQL
- **ORM:** Prisma 5.22.0
- **Authentication:** JWT + Passport
- **Validation:** class-validator + class-transformer
- **Testing:** Jest + Supertest

## 📋 Prerequisites

- Node.js (v18+ recommended)
- PostgreSQL (v14+ recommended)
- npm or yarn

## 🛠️ Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Update .env with your PostgreSQL credentials
```

## 🔧 Configuration

Configure the following environment variables in `.env`:

```env
# Database Configuration
DATABASE_URL="postgresql://username:password@localhost:5432/ecocart_db?schema=public"

# JWT Configuration
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
JWT_EXPIRES_IN="24h"

# Application Configuration
PORT=3000
NODE_ENV="development"

# CORS Configuration
FRONTEND_URL="http://localhost:5173"

# Admin Seed Configuration (for initial setup only)
ADMIN_EMAIL="admin@ecocart.com"
ADMIN_PASSWORD="AdminSecure123!"
ADMIN_FULL_NAME="System Administrator"

# Bcrypt Configuration
BCRYPT_ROUNDS=10
```

**Important Configuration Notes:**

- `JWT_SECRET`: Use a strong, randomly generated secret in production (see "How to Generate a Secure JWT Secret" section)
- `JWT_EXPIRES_IN`: Supports formats like `15m`, `1h`, `24h`, `7d`
- `BCRYPT_ROUNDS`: Higher = more secure but slower (10-12 recommended)
- Never commit real secrets to version control

## 📦 Database Setup

### Quick Setup (Automated - Windows):

```bash
# One command to set up everything
npm run db:setup
```

This script will:
- Check PostgreSQL service
- Validate Prisma schema
- Generate Prisma client
- Run migrations
- Seed admin user
- Verify connection

### Manual Setup:

```bash
# 1. Ensure PostgreSQL is running
Get-Service postgresql*

# 2. Generate Prisma client
npm run prisma:generate

# 3. Create and run migrations
npm run prisma:migrate
# When prompted, enter migration name: init_auth_user_management

# 4. Seed database (creates admin account)
npm run prisma:seed

# 5. Verify connection
npm run db:verify

# 6. Open Prisma Studio (optional)
npm run prisma:studio
```

### First Time PostgreSQL Setup:

If PostgreSQL is not installed, see **[POSTGRESQL_SETUP.md](./POSTGRESQL_SETUP.md)** for detailed installation instructions.

## 🔑 API Endpoints

### Authentication

#### Register New User
```
POST /api/v1/auth/register
```

Creates a new customer account.

**Request Body:**
```json
{
  "fullName": "John Doe",
  "email": "john@example.com",
  "password": "SecurePassword123!"
}
```

**Success Response (201):**
```json
{
  "statusCode": 201,
  "message": "User registered successfully",
  "data": {
    "id": "uuid",
    "fullName": "John Doe",
    "email": "john@example.com",
    "role": "CUSTOMER",
    "isActive": true,
    "createdAt": "2026-12-24T12:00:00.000Z",
    "updatedAt": "2026-12-24T12:00:00.000Z"
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `400` - Invalid input (missing fields, weak password, invalid email)
- `409` - Email already registered

**Password Requirements:**
- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number
- At least one special character (@$!%*?&#)

---

#### Login
```
POST /api/v1/auth/login
```

Authenticates an existing user and returns a JWT access token.

**Request Body:**
```json
{
  "email": "john@example.com",
  "password": "SecurePassword123!"
}
```

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "user": {
      "id": "uuid",
      "fullName": "John Doe",
      "email": "john@example.com",
      "role": "CUSTOMER",
      "isActive": true
    }
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `400` - Invalid input (missing email/password, malformed email)
- `401` - Invalid credentials or inactive account

**Security Features:**
- Passwords verified using bcrypt
- Generic error messages (no user enumeration)
- Inactive accounts cannot login
- Email normalized to lowercase

**JWT Token Usage:**

After successful login, include the access token in subsequent requests:

```bash
# Using curl
curl -X GET http://localhost:3000/api/v1/protected-endpoint \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# Using JavaScript fetch
fetch('http://localhost:3000/api/v1/protected-endpoint', {
  headers: {
    'Authorization': 'Bearer YOUR_ACCESS_TOKEN'
  }
});
```

**JWT Token Structure:**

The JWT token contains:
```json
{
  "sub": "user-uuid",
  "email": "john@example.com",
  "role": "CUSTOMER",
  "iat": 1234567890,
  "exp": 1234654290
}
```

**Token Expiration:**
- Default: 24 hours (configurable via `JWT_EXPIRES_IN`)
- Recommended for production: 15 minutes with refresh token

---

#### Get Current User
```
GET /api/v1/auth/me
```

Returns the authenticated user's profile information.

**Authentication Required:** Yes (JWT Bearer token)

**Request Headers:**
```
Authorization: Bearer <access_token>
```

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "User profile retrieved successfully",
  "data": {
    "id": "uuid",
    "fullName": "John Doe",
    "email": "john@example.com",
    "role": "CUSTOMER",
    "isActive": true
  },
  "timestamp": "2026-12-24T12:00:00.000Z"
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)

---

### Authorization & Access Control

#### Customer Access Test
```
GET /api/v1/access/customer
```

Test endpoint to verify customer-level access.

**Access:** CUSTOMER and ADMIN roles  
**Authentication Required:** Yes

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Customer access granted",
  "data": {
    "accessLevel": "CUSTOMER",
    "authenticatedUser": {
      "id": "uuid",
      "email": "user@example.com",
      "role": "CUSTOMER"
    }
  }
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)

---

#### Admin Access Test
```
GET /api/v1/access/admin
```

Test endpoint to verify administrator access.

**Access:** ADMIN role only  
**Authentication Required:** Yes

**Success Response (200):**
```json
{
  "statusCode": 200,
  "message": "Administrator access granted",
  "data": {
    "accessLevel": "ADMIN",
    "authenticatedUser": {
      "id": "uuid",
      "email": "admin@example.com",
      "role": "ADMIN"
    }
  }
}
```

**Error Responses:**
- `401` - Unauthorized (missing or invalid token)
- `403` - Forbidden (insufficient permissions)

---

### Access Control Matrix

| Endpoint | No Auth | CUSTOMER | ADMIN |
|----------|---------|----------|-------|
| POST /auth/register | ✓ | ✓ | ✓ |
| POST /auth/login | ✓ | ✓ | ✓ |
| GET /auth/me | ✗ | ✓ | ✓ |
| GET /access/customer | ✗ | ✓ | ✓ |
| GET /access/admin | ✗ | ✗ | ✓ |

---

### How to Generate a Secure JWT Secret

For production deployment, generate a strong JWT secret:

```bash
# Using Node.js crypto
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Using OpenSSL
openssl rand -hex 64

# Using PowerShell (Windows)
[Convert]::ToBase64String((1..64|%{Get-Random -Minimum 0 -Maximum 255}))
```

**⚠️ Never commit JWT_SECRET to version control!**

---

## 🏃 Running the Application

```bash
# Development mode
npm run start:dev

# Production mode
npm run build
npm run start:prod

# Debug mode
npm run start:debug
```

The API will be available at `http://localhost:3000/api`

## 🧪 Testing

```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov

# Watch mode
npm run test:watch
```

## 📚 API Documentation

Once the application is running, access Swagger documentation at:
```
http://localhost:3000/api/docs
```

## 🔑 API Versioning

All endpoints are prefixed with `/api/v1`:

```
http://localhost:3000/api/v1/auth/login
http://localhost:3000/api/v1/users
```

## 📁 Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma       # Database schema
│   ├── migrations/         # Database migrations
│   └── seed.ts            # Database seeding script
├── src/
│   ├── auth/              # Authentication module
│   ├── users/             # User management module
│   ├── prisma/            # Prisma service
│   ├── common/            # Shared utilities
│   │   ├── decorators/   # Custom decorators
│   │   ├── guards/       # Authentication & authorization guards
│   │   ├── filters/      # Exception filters
│   │   ├── interceptors/ # Response interceptors
│   │   └── dto/          # Data transfer objects
│   ├── app.module.ts     # Root module
│   └── main.ts           # Application entry point
├── test/                  # E2E tests
├── .env                   # Environment variables (not in git)
├── .env.example          # Example environment variables
├── package.json
├── tsconfig.json
└── nest-cli.json
```

## 🔐 Default Admin Credentials

After running the seed script, use these credentials to login as admin:

```
Email: admin@ecocart.com
Password: AdminSecure123!
```

**⚠️ Change these credentials in production!**

## 📝 Available Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Build the application |
| `npm run start:dev` | Start in development mode |
| `npm run start:prod` | Start in production mode |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Run E2E tests |
| `npm run prisma:migrate` | Run database migrations |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:seed` | Seed database |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm run prisma:validate` | Validate Prisma schema |
| `npm run db:setup` | Automated database setup (Windows) |
| `npm run db:verify` | Verify database connection |
| `npm run test:registration` | Manual registration test |
| `npm run test:login` | Manual login test (node test-login.js) |
| `npm run test:rbac` | Manual RBAC test (node test-rbac.js) |
| `npm run test:security` | Comprehensive security tests (60+ tests) |

## 🌐 CORS Configuration

CORS is configured to allow requests from:
- `http://localhost:5173` (Vite frontend)
- Configured `FRONTEND_URL` from environment

## 🛡️ Security Features

- **Password hashing** with bcrypt (10 rounds, configurable)
- **JWT-based authentication** with signature verification
- **Role-based access control (RBAC)**
  - CUSTOMER role (default for registration)
  - ADMIN role (assigned via seed/admin process)
- **Rate limiting** (5 auth requests/minute, 10 global requests/minute)
- **Input validation** on all endpoints (class-validator)
- **Global exception handling** with generic error messages
- **SQL injection protection** via Prisma parameterized queries
- **Environment validation** at startup
- **Database role authority** (roles never trusted from client)
- **Protected endpoints** with JWT + Role guards
- **CORS configuration** for specific origins
- **No sensitive data exposure** (passwords, hashes, secrets)

---

## 🔒 Security Best Practices

### Production Deployment

**Before deploying to production**:

1. **Generate a strong JWT secret** (minimum 64 characters):
   ```bash
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```

2. **Update environment variables**:
   ```env
   JWT_SECRET="<your-generated-secret-128-chars>"
   JWT_EXPIRES_IN="15m"
   NODE_ENV="production"
   ```

3. **Enable SSL/TLS** for database connections

4. **Configure production CORS** origins

5. **Set up monitoring** and alerts

6. **Enable database backups**

### Environment Validation

The application validates required environment variables on startup:
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - JWT signing secret
- `JWT_EXPIRES_IN` - Token expiration

**Production Safeguards**:
- Fails to start with weak JWT secrets in production
- Warns about development secrets in development mode
- Validates secret length (minimum 32 characters)

### Rate Limiting

**Global**: 10 requests per minute  
**Authentication**:
- Registration: 5 per minute
- Login: 5 per minute

Exceeding limits returns HTTP 429 (Too Many Requests).

---

## 🔐 Role-Based Access Control

### User Roles

- **CUSTOMER**: Default role for all registrations
- **ADMIN**: Administrative access (seed script only)

### Role Assignment Rules

- Registration always creates CUSTOMER accounts
- ADMIN role cannot be assigned via registration
- Roles are enforced at the application level
- Database role is always authoritative
- JWT strategy validates role on every request

### Protecting Endpoints

```typescript
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { Roles } from './auth/decorators/roles.decorator';
import { Role } from '@prisma/client';

// Require authentication only
@UseGuards(JwtAuthGuard)
@Get('profile')
async getProfile() {
  // Any authenticated user
}

// Require specific role
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.ADMIN)
@Get('orders')
async getOrders() {
  // Both CUSTOMER and ADMIN allowed
}

// Admin only
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Delete('users/:id')
async deleteUser() {
  // Only ADMIN allowed
}
```

### Getting Current User

```typescript
import { CurrentUser } from './auth/decorators/current-user.decorator';

@Get('profile')
@UseGuards(JwtAuthGuard)
async getProfile(@CurrentUser() user: any) {
  // user contains: id, email, fullName, role, isActive
  return user;
}
```

## 📊 Database Schema

### User Model

```prisma
model User {
  id           String   @id @default(uuid())
  fullName     String
  email        String   @unique
  passwordHash String
  role         Role     @default(CUSTOMER)
  isActive     Boolean  @default(true)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

enum Role {
  CUSTOMER
  ADMIN
}
```

## 🤝 Contributing

1. Create a new branch
2. Make your changes
3. Write/update tests
4. Ensure all tests pass
5. Submit a pull request

## 📄 License

ISC
