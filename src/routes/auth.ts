import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import type { User } from '../db/schema';
import { authMiddleware } from '../middleware/auth';
import { authRateLimiter } from '../middleware/rateLimit';
import * as authService from '../services/auth';
import { LoginRequest, RefreshTokenRequest, RegisterRequest } from '../types';

const auth = new Hono();

// Apply rate limiting to auth endpoints
auth.use('/register', authRateLimiter);
auth.use('/login', authRateLimiter);
auth.use('/refresh', authRateLimiter);

function formatUserResponse(user: User) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    stripeAccountStatus: user.stripeAccountStatus,
    createdAt: user.createdAt.toISOString(),
  };
}

// POST /auth/register
auth.post('/register', zValidator('json', RegisterRequest), async (c) => {
  const data = c.req.valid('json');

  const { user, accessToken, refreshToken } = await authService.register(data);

  return c.json(
    {
      accessToken,
      refreshToken,
      expiresIn: 1800, // 30 minutes in seconds
      user: formatUserResponse(user),
    },
    201
  );
});

// POST /auth/login
auth.post('/login', zValidator('json', LoginRequest), async (c) => {
  const { email, password } = c.req.valid('json');

  const { user, accessToken, refreshToken } = await authService.login(email, password);

  return c.json({
    accessToken,
    refreshToken,
    expiresIn: 1800,
    user: formatUserResponse(user),
  });
});

// POST /auth/refresh
auth.post('/refresh', zValidator('json', RefreshTokenRequest), async (c) => {
  const { refreshToken } = c.req.valid('json');

  const {
    accessToken,
    refreshToken: newRefreshToken,
    user,
  } = await authService.refreshTokens(refreshToken);

  return c.json({
    accessToken,
    refreshToken: newRefreshToken,
    expiresIn: 1800,
    user: formatUserResponse(user),
  });
});

// POST /auth/logout
auth.post('/logout', authMiddleware, async (c) => {
  const authHeader = c.req.header('Authorization')!;
  const token = authHeader.slice(7);

  await authService.logout(token);

  return c.body(null, 204);
});

export default auth;
