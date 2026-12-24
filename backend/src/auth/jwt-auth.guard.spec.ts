import { UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard integration boundary', () => {
  it('fails closed until the auth module provides JWT verification', () => {
    expect(() => new JwtAuthGuard().canActivate()).toThrow(
      UnauthorizedException,
    );
  });
});
