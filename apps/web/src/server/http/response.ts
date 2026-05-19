import { NextResponse } from 'next/server';
import type { HttpError } from './errors';
import { env } from '../env';

export function json<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function error(
  status: number,
  code: string,
  details?: unknown,
  requestId?: string,
): NextResponse {
  const body: { error: { code: string; details?: unknown; requestId?: string } } = {
    error: { code },
  };
  if (requestId) body.error.requestId = requestId;
  if (env.NODE_ENV !== 'production' && details !== undefined) {
    body.error.details = details;
  }
  const res = NextResponse.json(body, { status });
  if (requestId) res.headers.set('X-Request-ID', requestId);
  return res;
}

// Map a thrown HttpError to a NextResponse. Use from route-handler catch blocks
// or from a `withAuth` wrapper.
export function fromHttpError(e: HttpError, requestId?: string): NextResponse {
  return error(e.status, e.code, e.details, requestId);
}
