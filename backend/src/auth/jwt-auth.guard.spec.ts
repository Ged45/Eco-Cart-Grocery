import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { signAccessToken } from './token.util';

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard();

  const createCtx = (authorization?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: authorization ? { authorization } : {},
        }),
      }),
    }) as unknown as ExecutionContext;

  it('rejects requests without a Bearer token', () => {
    expect(() => guard.canActivate(createCtx())).toThrow(UnauthorizedException);
  });

  it('rejects an invalid token', () => {
    expect(() => guard.canActivate(createCtx('Bearer not-a-jwt'))).toThrow(
      UnauthorizedException,
    );
  });

  it('accepts a valid access token and attaches the user', () => {
    const token = signAccessToken({
      sub: '11111111-1111-4111-8111-111111111111',
      email: 'customer@example.com',
      role: 'CUSTOMER',
    });
    const request = {
      headers: { authorization: `Bearer ${token}` },
    } as { headers: Record<string, string>; user?: unknown };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    expect(guard.canActivate(ctx)).toBe(true);
    expect(request.user).toMatchObject({
      sub: '11111111-1111-4111-8111-111111111111',
      role: 'CUSTOMER',
    });
  });
});
