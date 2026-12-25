import { CanActivate, Injectable, UnauthorizedException } from '@nestjs/common';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(): boolean {
    throw new UnauthorizedException(
      'JWT authentication is not configured. Integrate the auth module before enabling cart and checkout routes.',
    );
  }
}
