## Phase 05 & 06: RBAC and Protected Endpoints - Manual Testing Guide

## Prerequisites

1. **Database running and migrated**
   ```bash
   npm run prisma:migrate
   ```

2. **Database seeded with test users**
   ```bash
   npm run prisma:seed
   ```

3. **Backend server running**
   ```bash
   npm run start:dev
   ```

4. **Server accessible at**: `http://localhost:3000`

---

## Test Users

### Customer Account
- **Email**: `customer@ecocart.com`
- **Password**: `CustomerSecure123!`
- **Role**: CUSTOMER

### Admin Account
- **Email**: `admin@ecocart.com`
- **Password**: `AdminSecure123!`
- **Role**: ADMIN

---

## Step 1: Obtain Access Tokens

### Login as Customer

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@ecocart.com",
    "password": "CustomerSecure123!"
  }'
```

**Save the token:**
```bash
CUSTOMER_TOKEN="<paste-access-token-here>"
```

### Login as Admin

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@ecocart.com",
    "password": "AdminSecure123!"
  }'
```

**Save the token:**
```bash
ADMIN_TOKEN="<paste-access-token-here>"
```

---

## Step 2: Test Authentication

### Test 1: Access Protected Endpoint Without Token

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/auth/me
```

**Expected Response (401):**
```json
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

**Verification:**
- ✓ Returns HTTP 401
- ✓ No access without authentication

---

### Test 2: Access with Invalid Token

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer invalid-token"
```

**Expected Response (401):**
```json
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

**Verification:**
- ✓ Returns HTTP 401
- ✓ Rejects invalid tokens

---

### Test 3: Get Current User (Customer)

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

**Expected Response (200):**
```json
{
  "statusCode": 200,
  "message": "User profile retrieved successfully",
  "data": {
    "id": "uuid",
    "fullName": "Customer User",
    "email": "customer@ecocart.com",
    "role": "CUSTOMER",
    "isActive": true
  },
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Returns HTTP 200
- ✓ Returns user profile
- ✓ Role is CUSTOMER
- ✓ No `passwordHash` in response

---

### Test 4: Get Current User (Admin)

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Expected Response (200):**
- Same structure as above
- Role is ADMIN

---

## Step 3: Test Customer Endpoint Access

### Test 5: Customer Accesses Customer Endpoint

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/customer \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

**Expected Response (200):**
```json
{
  "statusCode": 200,
  "message": "Customer access granted",
  "data": {
    "accessLevel": "CUSTOMER",
    "authenticatedUser": {
      "id": "uuid",
      "email": "customer@ecocart.com",
      "role": "CUSTOMER"
    }
  },
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Returns HTTP 200
- ✓ Customer can access customer endpoint
- ✓ Correct access level returned

---

### Test 6: Admin Accesses Customer Endpoint

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/customer \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Expected Response (200):**
```json
{
  "statusCode": 200,
  "message": "Customer access granted",
  "data": {
    "accessLevel": "CUSTOMER",
    "authenticatedUser": {
      "id": "uuid",
      "email": "admin@ecocart.com",
      "role": "ADMIN"
    }
  },
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Returns HTTP 200
- ✓ Admin can access customer endpoint
- ✓ Admin role preserved in response

---

### Test 7: Access Customer Endpoint Without Token

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/customer
```

**Expected Response (401):**
```json
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

**Verification:**
- ✓ Returns HTTP 401
- ✓ Authentication required

---

## Step 4: Test Admin Endpoint Access

### Test 8: Admin Accesses Admin Endpoint

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/admin \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Expected Response (200):**
```json
{
  "statusCode": 200,
  "message": "Administrator access granted",
  "data": {
    "accessLevel": "ADMIN",
    "authenticatedUser": {
      "id": "uuid",
      "email": "admin@ecocart.com",
      "role": "ADMIN"
    }
  },
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Returns HTTP 200
- ✓ Admin can access admin endpoint
- ✓ Correct access level returned

---

### Test 9: Customer Attempts Admin Endpoint (DENIED)

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/admin \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

**Expected Response (403):**
```json
{
  "statusCode": 403,
  "message": "Insufficient permissions",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Returns HTTP 403 Forbidden
- ✓ Customer denied access to admin endpoint
- ✓ Appropriate error message

---

### Test 10: Access Admin Endpoint Without Token

**Request:**
```bash
curl -X GET http://localhost:3000/api/v1/access/admin
```

**Expected Response (401):**
```json
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

**Verification:**
- ✓ Returns HTTP 401
- ✓ Authentication required

---

## Step 5: Regression Tests

### Test 11: Registration Still Works (Public)

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "New Test User",
    "email": "newuser@example.com",
    "password": "NewPassword123!"
  }'
```

**Expected Response (201):**
- Registration successful
- Role is CUSTOMER (default)

**Verification:**
- ✓ Public endpoint still accessible
- ✓ Registration still works
- ✓ Default role is CUSTOMER

---

### Test 12: Login Still Works (Public)

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@ecocart.com",
    "password": "CustomerSecure123!"
  }'
```

**Expected Response (200):**
- Login successful
- Access token returned

**Verification:**
- ✓ Public endpoint still accessible
- ✓ Login still works
- ✓ JWT token returned

---

## Access Control Matrix

| Endpoint | No Auth | Customer | Admin |
|----------|---------|----------|-------|
| POST /auth/register | ✓ 201 | ✓ 201 | ✓ 201 |
| POST /auth/login | ✓ 200 | ✓ 200 | ✓ 200 |
| GET /auth/me | ✗ 401 | ✓ 200 | ✓ 200 |
| GET /access/customer | ✗ 401 | ✓ 200 | ✓ 200 |
| GET /access/admin | ✗ 401 | ✗ 403 | ✓ 200 |

**Legend:**
- ✓ = Allowed with status code
- ✗ = Denied with status code

---

## Automated Test Script

Run the automated HTTP test script:

```bash
npm run test:rbac
```

This script will:
- Login as customer and admin
- Test all endpoints with both roles
- Test without authentication
- Test invalid tokens
- Verify access control rules
- Test regression scenarios

**Note:** Ensure the backend server is running before executing.

---

## Security Checklist

### Authentication
- [x] Missing token returns 401
- [x] Invalid token returns 401
- [x] Expired token returns 401 (automatic via JWT)
- [x] Valid tokens accepted

### Authorization
- [x] Customer can access customer endpoints
- [x] Admin can access customer endpoints
- [x] Admin can access admin endpoints
- [x] Customer CANNOT access admin endpoints (403)
- [x] Unauthenticated users denied (401)

### Role Management
- [x] Registration creates CUSTOMER role only
- [x] ADMIN role not creatable via registration
- [x] Database role is authoritative
- [x] JWT strategy loads current role from database
- [x] Role from request body ignored

### Data Protection
- [x] Password hash never exposed
- [x] Only safe user data returned
- [x] JWT secret not exposed
- [x] Token contains minimal necessary data

---

## PowerShell Testing (Windows)

If using PowerShell:

```powershell
# Login as customer
$customerResponse = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/login" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"email":"customer@ecocart.com","password":"CustomerSecure123!"}'

$customerToken = $customerResponse.data.accessToken

# Test customer endpoint
$headers = @{
  "Authorization" = "Bearer $customerToken"
}

Invoke-RestMethod -Uri "http://localhost:3000/api/v1/access/customer" `
  -Method GET `
  -Headers $headers

# Test admin endpoint (should be denied)
Invoke-RestMethod -Uri "http://localhost:3000/api/v1/access/admin" `
  -Method GET `
  -Headers $headers
```

---

## Troubleshooting

### Server not responding
```bash
# Check if server is running
curl http://localhost:3000/api/v1/auth/login

# Start the server
npm run start:dev
```

### Database error
```bash
# Verify database
npm run db:verify

# Run migrations
npm run prisma:migrate

# Seed test users
npm run prisma:seed
```

### Token expired
- Login again to get a new token
- Default expiration: 24 hours
- Configure via `JWT_EXPIRES_IN` in .env

### 403 Forbidden
- Check user role
- Verify endpoint requires correct role
- Customer cannot access admin endpoints

---

## Role-Based Access Patterns

### For Future Development

**Customer-Only Endpoint:**
```typescript
@Get('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER)
async getMyOrders(@CurrentUser() user) {
  // Customer can only see their own orders
}
```

**Admin-Only Endpoint:**
```typescript
@Get('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
async getAllUsers() {
  // Admin can see all users
}
```

**Multiple Roles:**
```typescript
@Get('profile/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.ADMIN)
async getProfile(@Param('id') id: string, @CurrentUser() user) {
  // Customer can access own profile
  // Admin can access any profile
}
```

---

## Next Steps

After verifying RBAC:

1. Test with different user accounts
2. Verify role persistence across sessions
3. Test with expired tokens
4. Implement business logic with proper authorization
5. Add resource ownership checks
6. Implement audit logging for sensitive operations

---

## Notes

- All endpoints use API versioning (`/api/v1/`)
- Guard order matters: `JwtAuthGuard` before `RolesGuard`
- Roles are enforced at the application level
- Database role is always authoritative
- JWT strategy validates user exists and is active on every request
