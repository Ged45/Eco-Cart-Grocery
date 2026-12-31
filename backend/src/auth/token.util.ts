import { UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';

export type UserRole = 'CUSTOMER' | 'ADMIN';

export interface TokenUser {
  sub: string;
  email: string;
  role: UserRole;
}

export interface AccessTokenPayload extends TokenUser {
  type: 'access';
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload extends TokenUser {
  type: 'refresh';
  iat?: number;
  exp?: number;
}

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length > 0) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production.');
  }
  return 'development-only-insecure-jwt-secret';
}

function expiresIn(value: string | undefined, fallback: string) {
  return (value && value.trim()) || fallback;
}

export function signAccessToken(user: TokenUser): string {
  return jwt.sign(
    { sub: user.sub, email: user.email, role: user.role, type: 'access' },
    jwtSecret(),
    {
      expiresIn: expiresIn(
        process.env.JWT_EXPIRES_IN,
        '15m',
      ) as jwt.SignOptions['expiresIn'],
    },
  );
}

export function signRefreshToken(user: TokenUser): string {
  return jwt.sign(
    { sub: user.sub, email: user.email, role: user.role, type: 'refresh' },
    jwtSecret(),
    {
      expiresIn: expiresIn(
        process.env.JWT_REFRESH_EXPIRES_IN,
        '7d',
      ) as jwt.SignOptions['expiresIn'],
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const payload = jwt.verify(token, jwtSecret()) as AccessTokenPayload;
    if (payload.type !== 'access' || !payload.sub || !payload.role) {
      throw new Error('Unexpected token payload.');
    }
    return payload;
  } catch {
    throw new UnauthorizedException('Invalid or expired access token.');
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  try {
    const payload = jwt.verify(token, jwtSecret()) as RefreshTokenPayload;
    if (payload.type !== 'refresh' || !payload.sub) {
      throw new Error('Unexpected token payload.');
    }
    return payload;
  } catch {
    throw new UnauthorizedException('Invalid or expired refresh token.');
  }
}

export function extractBearerToken(
  authorization: string | undefined,
): string | null {
  if (!authorization) return null;
  const [scheme, token] = authorization.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
}

export function getOptionalTokenUser(req: RequestLike): AccessTokenPayload | null {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header) return null;
  const token = extractBearerToken(header);
  if (!token) {
    throw new UnauthorizedException('Authorization header must use Bearer.');
  }
  return verifyAccessToken(token);
}
