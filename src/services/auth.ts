import { eq } from 'drizzle-orm';
import { jwtVerify, SignJWT } from 'jose';
import { db } from '../db';
import { type NewUser, type User, users } from '../db/schema';
import { ConflictError, UnauthorizedError, ValidationError } from '../middleware/error';
import type { JwtPayload, UserRole } from '../types';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-in-prod');
const ACCESS_TOKEN_EXPIRY = '30m';
const REFRESH_TOKEN_EXPIRY = '7d';

// Simple token blacklist for logout (in production, use Redis)
const tokenBlacklist = new Set<string>();

export async function hashPassword(password: string): Promise<string> {
  return await Bun.password.hash(password, {
    algorithm: 'argon2id',
    memoryCost: 65536,
    timeCost: 3,
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await Bun.password.verify(password, hash);
}

export async function generateAccessToken(user: User): Promise<string> {
  const payload: Partial<JwtPayload> = {
    sub: user.id,
    email: user.email,
    role: user.role as UserRole,
    type: 'access',
  };

  return new SignJWT(payload as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .sign(JWT_SECRET);
}

export async function generateRefreshToken(user: User): Promise<string> {
  const payload: Partial<JwtPayload> = {
    sub: user.id,
    email: user.email,
    role: user.role as UserRole,
    type: 'refresh',
  };

  return new SignJWT(payload as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(REFRESH_TOKEN_EXPIRY)
    .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  if (tokenBlacklist.has(token)) {
    throw new UnauthorizedError('Token has been revoked');
  }

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as unknown as JwtPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }
}

export async function register(data: {
  email: string;
  password: string;
  role: UserRole;
  firstName?: string;
  lastName?: string;
}): Promise<{ user: User; accessToken: string; refreshToken: string }> {
  // Check if email already exists
  const existingUser = await db.query.users.findFirst({
    where: eq(users.email, data.email.toLowerCase()),
  });

  if (existingUser) {
    throw new ConflictError('Email already registered');
  }

  // Validate password strength
  if (data.password.length < 8) {
    throw new ValidationError('Password must be at least 8 characters');
  }

  const passwordHash = await hashPassword(data.password);

  const [user] = await db
    .insert(users)
    .values({
      email: data.email.toLowerCase(),
      passwordHash,
      role: data.role,
      firstName: data.firstName,
      lastName: data.lastName,
    } as NewUser)
    .returning();

  const accessToken = await generateAccessToken(user);
  const refreshToken = await generateRefreshToken(user);

  return { user, accessToken, refreshToken };
}

export async function login(
  email: string,
  password: string
): Promise<{ user: User; accessToken: string; refreshToken: string }> {
  const user = await db.query.users.findFirst({
    where: eq(users.email, email.toLowerCase()),
  });

  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const isValidPassword = await verifyPassword(password, user.passwordHash);

  if (!isValidPassword) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const accessToken = await generateAccessToken(user);
  const refreshToken = await generateRefreshToken(user);

  return { user, accessToken, refreshToken };
}

export async function refreshTokens(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string; user: User }> {
  const payload = await verifyToken(refreshToken);

  if (payload.type !== 'refresh') {
    throw new UnauthorizedError('Invalid token type');
  }

  const user = await db.query.users.findFirst({
    where: eq(users.id, payload.sub),
  });

  if (!user) {
    throw new UnauthorizedError('User not found');
  }

  // Blacklist the old refresh token (rotation)
  tokenBlacklist.add(refreshToken);

  const newAccessToken = await generateAccessToken(user);
  const newRefreshToken = await generateRefreshToken(user);

  return { accessToken: newAccessToken, refreshToken: newRefreshToken, user };
}

export async function logout(token: string): Promise<void> {
  tokenBlacklist.add(token);
}

export async function getUserById(id: number): Promise<User | null> {
  const user = await db.query.users.findFirst({
    where: eq(users.id, id),
  });
  return user || null;
}

export async function updateUser(
  id: number,
  data: { firstName?: string; lastName?: string }
): Promise<User> {
  const [user] = await db
    .update(users)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(users.id, id))
    .returning();

  return user;
}
