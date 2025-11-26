import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import type { User } from '../db/schema';
import { authMiddleware, requireSeller } from '../middleware/auth';
import * as authService from '../services/auth';
import * as paymentService from '../services/payments';
import { UpdateUserRequest } from '../types';

const users = new Hono();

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

// GET /users/me
users.get('/me', authMiddleware, async (c) => {
  const user = c.get('user');
  return c.json(formatUserResponse(user));
});

// PATCH /users/me
users.patch('/me', authMiddleware, zValidator('json', UpdateUserRequest), async (c) => {
  const user = c.get('user');
  const data = c.req.valid('json');

  const updatedUser = await authService.updateUser(user.id, data);

  return c.json(formatUserResponse(updatedUser));
});

// POST /users/me/stripe/connect - Generate Stripe Connect onboarding link
users.post('/me/stripe/connect', authMiddleware, requireSeller(), async (c) => {
  const user = c.get('user');

  const url = await paymentService.createStripeConnectOnboardingLink(user);

  return c.json({ url });
});

export default users;
