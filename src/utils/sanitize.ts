// Input sanitization utilities for preventing XSS attacks

// HTML entity encoding map
const htmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#96;',
  '=': '&#x3D;',
};

/**
 * Escapes HTML entities in a string to prevent XSS
 */
export function escapeHtml(str: string): string {
  return str.replace(/[&<>"'`=/]/g, (char) => htmlEntities[char] || char);
}

/**
 * Strips all HTML tags from a string
 */
export function stripHtml(str: string): string {
  return str.replace(/<[^>]*>/g, '');
}

/**
 * Sanitizes a string by stripping HTML and trimming
 */
export function sanitizeString(str: string): string {
  if (typeof str !== 'string') return str;
  return stripHtml(str).trim();
}

/**
 * Recursively sanitizes all string values in an object
 */
export function sanitizeObject<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;

  if (typeof obj === 'string') {
    return sanitizeString(obj) as T;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item)) as T;
  }

  if (typeof obj === 'object') {
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = sanitizeObject(value);
    }
    return result as T;
  }

  return obj;
}

/**
 * Validates that a string doesn't contain potential script injection
 */
export function isCleanInput(str: string): boolean {
  const dangerousPatterns = [
    /<script/i,
    /javascript:/i,
    /on\w+\s*=/i, // onclick, onerror, etc.
    /data:/i,
    /vbscript:/i,
  ];

  return !dangerousPatterns.some((pattern) => pattern.test(str));
}

/**
 * Sanitizes URL to prevent javascript: and data: URLs
 */
export function sanitizeUrl(url: string): string {
  const trimmed = url.trim().toLowerCase();

  if (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:') ||
    trimmed.startsWith('data:')
  ) {
    return '';
  }

  return url;
}

/**
 * Validates and sanitizes an array of URLs (e.g., for product images)
 */
export function sanitizeUrls(urls: string[]): string[] {
  return urls.map(sanitizeUrl).filter((url) => url.length > 0);
}
