import type { MiddlewareHandler } from 'hono';

export interface LogEntry {
  timestamp: string;
  method: string;
  path: string;
  status: number;
  duration: number;
  ip: string;
  userAgent: string;
  userId?: number;
}

// Request logging middleware
export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;
  const ip = c.req.header('x-forwarded-for') || c.req.header('x-real-ip') || 'unknown';
  const userAgent = c.req.header('user-agent') || 'unknown';

  await next();

  const duration = Date.now() - start;
  const status = c.res.status;
  const userId = c.get('user')?.id;

  const logEntry: LogEntry = {
    timestamp: new Date().toISOString(),
    method,
    path,
    status,
    duration,
    ip,
    userAgent,
    ...(userId && { userId }),
  };

  // Format log output
  const statusColor = status >= 500 ? '\x1b[31m' : status >= 400 ? '\x1b[33m' : '\x1b[32m';
  const reset = '\x1b[0m';

  console.log(
    `${logEntry.timestamp} ${method} ${path} ${statusColor}${status}${reset} ${duration}ms${
      userId ? ` user:${userId}` : ''
    }`
  );

  // In production, you might want to send logs to a centralized logging service
  // await sendToLogService(logEntry);
};

// Security event logger for auth-related actions
export function logSecurityEvent(
  event: 'login_success' | 'login_failed' | 'logout' | 'password_change' | 'token_refresh',
  details: {
    userId?: number;
    email?: string;
    ip: string;
    userAgent: string;
    reason?: string;
  }
): void {
  const logEntry = {
    timestamp: new Date().toISOString(),
    event,
    ...details,
  };

  console.log(`[SECURITY] ${JSON.stringify(logEntry)}`);

  // In production, these should be sent to a SIEM or security monitoring system
  // await sendToSecurityMonitoring(logEntry);
}

// Error logger for unhandled errors
export function logError(
  error: Error,
  context: {
    method: string;
    path: string;
    userId?: number;
    requestId?: string;
  }
): void {
  const logEntry = {
    timestamp: new Date().toISOString(),
    level: 'error',
    message: error.message,
    stack: error.stack,
    ...context,
  };

  console.error(`[ERROR] ${JSON.stringify(logEntry, null, 2)}`);

  // In production, send to error tracking service like Sentry
  // await sendToErrorTracking(logEntry);
}
