# Phase 04: Login API - Manual Testing Guide

## Prerequisites

Before testing the login API, ensure:

1. **Database is running and migrated**
   ```bash
   npm run prisma:migrate
   ```

2. **Database is seeded with test users**
   ```bash
   npm run prisma:seed
   ```

3. **Backend server is running**
   ```bash
   npm run start:dev
   ```

4. **Server is accessible at**: `http://localhost:3000`

---

## Default Test Users

After running the seed script, you should have these users:

### Admin User
- **Email**: `admin@ecocart.com`
- **Password**: `AdminSecure123!`
- **Role**: ADMIN

### Customer User
- **Email**: `customer@ecocart.com`
- **Password**: `CustomerSecure123!`
- **Role**: CUSTOMER

---

## Test Scenarios

### 1. Successful Login (Customer)

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@ecocart.com",
    "password": "CustomerSecure123!"
  }'
```

**Expected Response (HTTP 200):**
```json
{
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "user": {
      "id": "uuid-here",
      "fullName": "Customer User",
      "email": "customer@ecocart.com",
      "role": "CUSTOMER",
      "isActive": true
    }
  },
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Status code is 200
- ✓ Returns access token
- ✓ Token type is "Bearer"
- ✓ User information included
- ✓ No `passwordHash` in response
- ✓ Role is CUSTOMER

---

### 2. Successful Login (Admin)

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@ecocart.com",
    "password": "AdminSecure123!"
  }'
```

**Expected Response (HTTP 200):**
- Same structure as above but with `role: "ADMIN"`

---

### 3. Invalid Email

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "nonexistent@example.com",
    "password": "SomePassword123!"
  }'
```

**Expected Response (HTTP 401):**
```json
{
  "statusCode": 401,
  "message": "Invalid email or password",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Status code is 401
- ✓ Generic error message (doesn't reveal if email exists)

---

### 4. Invalid Password

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@ecocart.com",
    "password": "WrongPassword123!"
  }'
```

**Expected Response (HTTP 401):**
```json
{
  "statusCode": 401,
  "message": "Invalid email or password",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

**Verification:**
- ✓ Status code is 401
- ✓ Same error message as invalid email (security)

---

### 5. Missing Email

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "password": "SomePassword123!"
  }'
```

**Expected Response (HTTP 400):**
```json
{
  "statusCode": 400,
  "message": ["Email is required"],
  "error": "Bad Request",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

---

### 6. Missing Password

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@ecocart.com"
  }'
```

**Expected Response (HTTP 400):**
```json
{
  "statusCode": 400,
  "message": ["Password is required"],
  "error": "Bad Request",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

---

### 7. Malformed Email

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "not-an-email",
    "password": "SomePassword123!"
  }'
```

**Expected Response (HTTP 400):**
```json
{
  "statusCode": 400,
  "message": ["Please provide a valid email address"],
  "error": "Bad Request",
  "timestamp": "2024-12-24T12:00:00.000Z"
}
```

---

### 8. Email Case Insensitivity

**Request:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "CUSTOMER@ECOCART.COM",
    "password": "CustomerSecure123!"
  }'
```

**Expected Response (HTTP 200):**
- Login succeeds
- Returned email is lowercase: `customer@ecocart.com`

---

### 9. JWT Token Verification

After a successful login, verify the JWT token:

**Save the token from a successful login:**
```bash
TOKEN="<paste-access-token-here>"
```

**Decode the JWT payload (without verification):**

You can use an online tool like [jwt.io](https://jwt.io) or decode locally:

```bash
# Split token and decode payload (base64)
echo $TOKEN | cut -d. -f2 | base64 -d
```

**Expected JWT Payload:**
```json
{
  "sub": "user-uuid",
  "email": "customer@ecocart.com",
  "role": "CUSTOMER",
  "iat": 1234567890,
  "exp": 1234654290
}
```

**Verification:**
- ✓ Contains `sub` (user ID)
- ✓ Contains `email`
- ✓ Contains `role`
- ✓ Contains `iat` (issued at)
- ✓ Contains `exp` (expiration)
- ✓ No `password` or `passwordHash`

---

### 10. Using the JWT Token

**Protected endpoint example (future phases):**
```bash
TOKEN="<your-access-token>"

curl -X GET http://localhost:3000/api/v1/profile \
  -H "Authorization: Bearer $TOKEN"
```

---

## Automated Test Script

Run the automated HTTP test script:

```bash
node test-login.js
```

This script will:
- Test all login scenarios
- Verify response structures
- Check JWT token format
- Validate security measures

**Note:** Ensure the backend server is running before executing the test script.

---

## Security Checklist

✓ **Password Security**
- Passwords compared using bcrypt
- No plaintext passwords in logs or responses
- Password hash never exposed in API responses

✓ **Error Messages**
- Generic "Invalid email or password" for both invalid email and password
- No distinction between non-existent users and wrong passwords
- No internal error details exposed to clients

✓ **JWT Security**
- Tokens signed with secret key
- Token expiration enforced
- User ID in `sub` claim
- Role from database, not client input
- No sensitive data in JWT payload

✓ **Input Validation**
- Email format validated
- Required fields enforced
- Input sanitized and normalized

✓ **Account Protection**
- Inactive accounts cannot login
- Deleted users rejected (via JWT strategy)
- Role always from current database state

---

## Troubleshooting

### Server not responding
```bash
# Check if server is running
curl http://localhost:3000/api/v1/auth/login

# Start the server
npm run start:dev
```

### Database connection error
```bash
# Verify database is running
npm run db:verify

# Run migrations
npm run prisma:migrate
```

### No test users exist
```bash
# Run seed script
npm run prisma:seed
```

### Token verification fails
- Ensure JWT_SECRET in .env matches the server configuration
- Check token expiration
- Verify token hasn't been tampered with

---

## PowerShell Testing (Windows)

If using PowerShell instead of bash:

```powershell
# Successful login
Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/login" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"email":"customer@ecocart.com","password":"CustomerSecure123!"}'

# Save token
$response = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/login" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"email":"customer@ecocart.com","password":"CustomerSecure123!"}'

$token = $response.data.accessToken
Write-Host "Token: $token"

# Use token in subsequent requests
$headers = @{
  "Authorization" = "Bearer $token"
}

Invoke-RestMethod -Uri "http://localhost:3000/api/v1/profile" `
  -Method GET `
  -Headers $headers
```

---

## Next Steps

After verifying the login API:

1. Test with different user accounts
2. Verify JWT token expiration
3. Test protected endpoints with the JWT token (Phase 05)
4. Implement role-based access control
5. Add refresh token functionality (if required)
6. Implement password reset flow (if required)

---

## Notes

- All times in JWT are in Unix timestamp format (seconds since epoch)
- Default token expiration: 24 hours (configurable in .env)
- Tokens are stateless - no server-side session storage
- For production: Use a strong, randomly generated JWT_SECRET
