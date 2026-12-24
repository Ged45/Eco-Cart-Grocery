# Phase 04: Login API - Quick Reference

## Login Endpoint

```
POST /api/v1/auth/login
```

### Request
```json
{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}
```

### Success Response (200)
```json
{
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGc...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "user": {
      "id": "uuid",
      "fullName": "User Name",
      "email": "user@example.com",
      "role": "CUSTOMER",
      "isActive": true
    }
  }
}
```

### Error Responses
- **400**: Missing/invalid email or password
- **401**: Invalid credentials or inactive account
- **500**: Internal server error

---

## Using JWT Token

### In Headers
```
Authorization: Bearer <your-access-token>
```

### curl Example
```bash
curl -X GET http://localhost:3000/api/v1/protected \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### JavaScript Example
```javascript
fetch('http://localhost:3000/api/v1/protected', {
  headers: {
    'Authorization': `Bearer ${accessToken}`
  }
});
```

---

## Default Test Users

### Customer
- Email: `customer@ecocart.com`
- Password: `CustomerSecure123!`

### Admin
- Email: `admin@ecocart.com`
- Password: `AdminSecure123!`

---

## Testing

### Manual Test Script
```bash
# Start server
npm run start:dev

# Run tests (in another terminal)
npm run test:login
```

### Manual curl Test
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@ecocart.com","password":"CustomerSecure123!"}'
```

---

## Environment Variables

```env
JWT_SECRET="your-secret-key"
JWT_EXPIRES_IN="24h"
```

---

## Implementation Files

### Core Files
- `src/auth/dto/login.dto.ts` - Request validation
- `src/auth/auth.service.ts` - Login logic
- `src/auth/auth.controller.ts` - Endpoint
- `src/auth/strategies/jwt.strategy.ts` - JWT validation
- `src/auth/guards/jwt-auth.guard.ts` - Auth guard

### Documentation
- `PHASE_04_MANUAL_TESTING.md` - Comprehensive testing guide
- `PHASE_04_SUMMARY.md` - Implementation details
- `PHASE_04_IMPLEMENTATION_REPORT.md` - Complete report

---

## Security Features

✓ Bcrypt password verification  
✓ JWT token generation  
✓ Generic error messages  
✓ No password exposure  
✓ Inactive account protection  
✓ Email normalization  
✓ Database role authority  

---

## Next Steps

Use `JwtAuthGuard` to protect endpoints:

```typescript
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Get('profile')
@UseGuards(JwtAuthGuard)
async getProfile(@Request() req) {
  return req.user;
}
```

---

## Troubleshooting

**Server not responding?**
```bash
npm run start:dev
```

**Database error?**
```bash
npm run prisma:migrate
npm run prisma:seed
```

**Token expired?**
- Default: 24 hours
- Configure via `JWT_EXPIRES_IN`

---

**Status:** ✅ Complete  
**Phase:** 04 of Eco-Cart Backend  
**Next:** Phase 05 - Protected Endpoints
