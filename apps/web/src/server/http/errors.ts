// Typed HTTP errors. The `withAuth` wrapper + `error()` helper map them to
// HTTP responses (security.md: prod responses are generic; dev includes
// details). Throw from services; never construct Response in services.

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(code);
    this.name = 'HttpError';
  }
}

export class BadRequestError extends HttpError {
  constructor(code = 'bad_request', details?: unknown) {
    super(400, code, details);
  }
}

export class ValidationError extends HttpError {
  constructor(details?: unknown) {
    super(400, 'invalid', details);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(code = 'unauthorized', details?: unknown) {
    super(401, code, details);
  }
}

export class ForbiddenError extends HttpError {
  constructor(code = 'forbidden', details?: unknown) {
    super(403, code, details);
  }
}

export class NotFoundError extends HttpError {
  constructor(code = 'not_found', details?: unknown) {
    super(404, code, details);
  }
}

export class ConflictError extends HttpError {
  constructor(code = 'conflict', details?: unknown) {
    super(409, code, details);
  }
}

export class RateLimitError extends HttpError {
  constructor(retryAfterSec: number) {
    super(429, 'rate_limited', { retryAfterSec });
  }
}

export class TooManyRequestsError extends HttpError {
  constructor(resource = 'resource') {
    super(429, `too_many_requests_${resource}`);
  }
}

export class NotImplementedError extends HttpError {
  constructor(code = 'not_implemented', details?: unknown) {
    super(501, code, details);
  }
}
