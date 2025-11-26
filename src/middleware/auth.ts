import type { Context, MiddlewareHandler } from 'hono';
import type { User } from '../db/schema';
import { getUserById, verifyToken } from '../services/auth';
import type { UserRole } from '../types';
import { ForbiddenError, UnauthorizedError } from './error';

// Extend Hono's context to include user
declare module 'hono' {
  interface ContextVariableMap {
    user: User;
    jwtPayload: { sub: number; email: string; role: UserRole };
  }
}

export const authMiddleware: MiddlewareHandler = async (c: Context, next) => {
  const authHeader = c.req.header('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or invalid authorization header');
  }

  const token = authHeader.slice(7);

  const payload = await verifyToken(token);

  if (payload.type !== 'access') {
    throw new UnauthorizedError('Invalid token type');
  }

  const user = await getUserById(payload.sub);

  if (!user) {
    throw new UnauthorizedError('User not found');
  }

  c.set('user', user);
  c.set('jwtPayload', { sub: payload.sub, email: payload.email, role: payload.role });

  await next();
};

export const optionalAuthMiddleware: MiddlewareHandler = async (c: Context, next) => {
  const authHeader = c.req.header('Authorization');

  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.slice(7);
      const payload = await verifyToken(token);

      if (payload.type === 'access') {
        const user = await getUserById(payload.sub);
        if (user) {
          c.set('user', user);
          c.set('jwtPayload', { sub: payload.sub, email: payload.email, role: payload.role });
        }
      }
    } catch {
      // Ignore auth errors for optional auth
    }
  }

  await next();
};

export function requireRole(...roles: UserRole[]): MiddlewareHandler {
  return async (c: Context, next) => {
    const user = c.get('user');

    if (!user) {
      throw new UnauthorizedError('Authentication required');
    }

    const userRole = user.role as UserRole;

    // 'both' role has access to both 'buyer' and 'seller' endpoints
    const hasAccess =
      roles.includes(userRole) ||
      (userRole === 'both' && (roles.includes('buyer') || roles.includes('seller')));

    if (!hasAccess) {
      throw new ForbiddenError(
        `This action requires one of the following roles: ${roles.join(', ')}`
      );
    }

    await next();
  };
}

export function requireSeller(): MiddlewareHandler {
  return requireRole('seller', 'both');
}

export function requireBuyer(): MiddlewareHandler {
  return requireRole('buyer', 'both');
}
