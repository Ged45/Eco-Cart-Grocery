import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Lightweight RBAC boundary guard for Product Catalogue Admin operations.
 * Accepts the caller's role from either a verified request user object (once JWT Auth is wired)
 * or the upstream gateway's X-User-Role header during independent component testing.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: { role?: string } }>();

    const userRole = request.user?.role;
    const roleHeader = request.headers['x-user-role'];
    const headerRole = Array.isArray(roleHeader) ? roleHeader[0] : roleHeader;
    const resolvedRole = userRole ?? headerRole;

    if (!resolvedRole || resolvedRole.trim().toUpperCase() !== 'ADMIN') {
      throw new ForbiddenException('Admin role required for this operation.');
    }

    return true;
  }
}
