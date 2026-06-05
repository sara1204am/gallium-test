// Double-submit CSRF: the `ga10_csrf` cookie value must equal the
// `X-CSRF-Token` header on mutation requests. Mismatch → 403.
import { ForbiddenError } from '../http/errors';
import { COOKIE_NAMES } from './cookies';
import { timingSafeEqual } from 'node:crypto';

export function verifyCsrf(req: Request): void {
  const cookieHeader = req.headers.get('cookie') ?? '';
  const cookieValue = readCookie(cookieHeader, COOKIE_NAMES.csrf);
  const headerValue = req.headers.get('x-csrf-token');

  if (!cookieValue || !headerValue) {
    throw new ForbiddenError('csrf_missing');
  }
  if (!constantTimeEqual(cookieValue, headerValue)) {
    throw new ForbiddenError('csrf_mismatch');
  }
}

function readCookie(header: string, name: string): string | null {
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
