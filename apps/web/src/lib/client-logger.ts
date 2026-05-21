// Minimal client-side logger. Used by the tracking pipeline to emit a single
// `warn` on flush failure (we intentionally do not retry — see usePageTracking).
// Kept dependency-free so it can be imported by both Client Components and
// small utility modules without dragging in pino or other server-only libs.

export const clientLogger = {
  warn: (msg: string, meta?: Record<string, unknown>): void => {
    if (typeof console !== 'undefined') {
      // eslint-disable-next-line no-console
      console.warn(`[client-tracking] ${msg}`, meta ?? '');
    }
  },
};
