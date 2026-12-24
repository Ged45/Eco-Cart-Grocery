# Phase 05 & 06: RBAC - Quick Reference

## Protected Endpoints

### GET /api/v1/auth/me
**Access**: Any authenticated user  
**Returns**: Current user profile

```bash
curl -X GET http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

### GET /api/v1/access/customer
**Access**: CUSTOMER + ADMIN  
**Returns**: Customer access confirmation

```bash
curl -X GET http://localhost:3000/api/v1/access/customer \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

### GET /api/v1/access/admin
**Access**: ADMIN only  
**Returns**: Admin access confirmation

```bash
curl -X GET http://localhost:3000/api/v1/access/admin \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## Access Matrix

| Endpoint | No Auth | CUSTOMER | ADMIN |
|----------|---------|----------|-------|
| POST /auth/register | ✓ | ✓ | ✓ |
| POST /auth/login | ✓ | ✓ | ✓ |
| GET /auth/me | ✗ 401 | ✓ 200 | ✓ 200 |
| GET /access/customer | ✗ 401 | ✓ 200 | ✓ 200 |
| GET /access/admin | ✗ 401 | ✗ 403 | ✓ 200 |

---

## HTTP Status Codes

| Code | Meaning | Usage |
|------|---------|-------|
| 200 | OK | Success |
| 201 | Created | Registration |
| 401 | Unauthorized | Missing/invalid token |
| 403 | Forbidden | Insufficient permissions |

---

## Implementation

### Roles Decorator
```typescript
import { Roles } from './decorators/roles.decorator';
import { Role } from '@prisma/client';

@Roles(Role.ADMIN)
@Roles(Role.CUSTOMER, Role.ADMIN)
```

### Applying Guards
```typescript
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Get('admin')
async adminOnly() {
  // ...
}
```

### Getting Current User
```typescript
import { CurrentUser } from './decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Get('profile')
async getProfile(@CurrentUser() user: any) {
  return user;
}
```

---

## Guard Order

**Correct:**
```typescript
@UseGuards(JwtAuthGuard, RolesGuard)
```

JwtAuthGuard MUST come before RolesGuard.

---

## Testing

### Manual Test Script
```bash
npm run test:rbac
```

### Get Tokens
```bash
# Customer
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@ecocart.com","password":"CustomerSecure123!"}'

# Admin
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@ecocart.com","password":"AdminSecure123!"}'
```

---

## Files

### Created
- `src/auth/decorators/roles.decorator.ts`
- `src/auth/decorators/current-user.decorator.ts`
- `src/auth/guards/roles.guard.ts`
- `src/access/access.controller.ts`
- `src/access/access.module.ts`

### Modified
- `src/auth/auth.controller.ts` (added /auth/me)
- `src/app.module.ts` (added AccessModule)

---

## Documentation

- **Manual Testing**: `PHASE_05_06_MANUAL_TESTING.md`
- **Full Details**: `PHASE_05_06_SUMMARY.md`
- **This Reference**: `PHASE_05_06_QUICK_REFERENCE.md`

---

**Status**: ✅ Complete  
**Phases**: 05 & 06  
**Next**: Phase 07 - Business Logic
