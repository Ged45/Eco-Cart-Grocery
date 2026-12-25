import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  extractBearerToken,
  verifyAccessToken,
} from '../../auth/token.util';

/**
 * Role-based access guard for administrative endpoints.
 * A Bearer JWT with role ADMIN is accepted in every environment. The
 * X-User-Role header exists only as a local component-test bridge and is
 * rejected in production.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: { role?: string } }>();

    const rawAuth = request.headers?.authorization;
    const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
    if (authHeader) {
      const token = extractBearerToken(authHeader);
      if (!token) {
        throw new UnauthorizedException(
          'Authorization header must use Bearer.',
        );
      }
      const payload = verifyAccessToken(token);
      if (payload.role !== 'ADMIN') {
        throw new ForbiddenException('Admin role required for this operation.');
      }
      request.user = { ...(request.user ?? {}), ...payload };
      return true;
    }

    const userRole = request.user?.role;
    if (userRole) {
      if (userRole.trim().toUpperCase() === 'ADMIN') return true;
      throw new ForbiddenException('Admin role required for this operation.');
    }

    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Admin role required for this operation.');
    }

    const roleHeader = request.headers?.['x-user-role'];
    const headerRole = Array.isArray(roleHeader) ? roleHeader[0] : roleHeader;
    if (headerRole && headerRole.trim().toUpperCase() === 'ADMIN') {
      return true;
    }

    throw new ForbiddenException('Admin role required for this operation.');
  }
}
