import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  AccessTokenPayload,
  extractBearerToken,
  verifyAccessToken,
} from './token.util';

export interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers?.authorization;
    const token = extractBearerToken(
      Array.isArray(header) ? header[0] : header,
    );
    if (!token) {
      throw new UnauthorizedException('Authentication token is required.');
    }
    request.user = verifyAccessToken(token);
    return true;
  }
}
