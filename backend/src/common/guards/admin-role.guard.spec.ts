import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminRoleGuard } from './admin-role.guard';

describe('AdminRoleGuard', () => {
  const guard = new AdminRoleGuard();

  const createCtx = (headers: Record<string, string>, user?: { role?: string }) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers, user }),
      }),
    }) as unknown as ExecutionContext;

  it('allows requests with X-User-Role: ADMIN', () => {
    expect(guard.canActivate(createCtx({ 'x-user-role': 'admin' }))).toBe(true);
  });

  it('allows requests with verified req.user.role = ADMIN', () => {
    expect(guard.canActivate(createCtx({}, { role: 'ADMIN' }))).toBe(true);
  });

  it('rejects requests without ADMIN role', () => {
    expect(() =>
      guard.canActivate(createCtx({ 'x-user-role': 'CUSTOMER' })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(createCtx({}))).toThrow(ForbiddenException);
  });
});
