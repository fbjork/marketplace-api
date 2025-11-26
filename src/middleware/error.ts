import type { Context, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string | number) {
    super('NOT_FOUND', id ? `${resource} with id ${id} not found` : `${resource} not found`, 404);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHORIZED', message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super('FORBIDDEN', message, 403);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('CONFLICT', message, 409, details);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('VALIDATION_ERROR', message, 400, details);
  }
}

function formatZodError(error: ZodError): { message: string; details: Record<string, string[]> } {
  const details: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const path = issue.path.join('.');
    if (!details[path]) {
      details[path] = [];
    }
    details[path].push(issue.message);
  }

  return {
    message: 'Validation failed',
    details,
  };
}

export const errorHandler: MiddlewareHandler = async (c: Context, next) => {
  try {
    await next();
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(
        {
          error: error.code,
          message: error.message,
          ...(error.details && { details: error.details }),
        },
        error.statusCode as 400 | 401 | 403 | 404 | 409 | 500
      );
    }

    if (error instanceof ZodError) {
      const { message, details } = formatZodError(error);
      return c.json(
        {
          error: 'VALIDATION_ERROR',
          message,
          details,
        },
        400
      );
    }

    if (error instanceof HTTPException) {
      return c.json(
        {
          error: 'HTTP_ERROR',
          message: error.message,
        },
        error.status
      );
    }

    // Log unexpected errors
    console.error('Unexpected error:', error);

    return c.json(
      {
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
      500
    );
  }
};
