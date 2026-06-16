import { pino } from 'pino';
import { env } from './env';

// pino-pretty uses worker threads — Next.js mis-resolves the worker entry
// inside `.next/server/vendor-chunks/`, causing repeated `MODULE_NOT_FOUND`
// uncaughtExceptions on every route compile. So we only enable the pretty
// transport when we're NOT running inside Next.js (CLI scripts, vitest).
// `NEXT_RUNTIME` is set by Next.js to 'nodejs' or 'edge' inside its server.
const insideNext = !!process.env.NEXT_RUNTIME;
const usePretty = env.NODE_ENV === 'development' && !insideNext;

// Redaction list for sensitive fields.
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    // Pino's `*` matches a single segment. List explicit depths so nested
    // dumps like `logger.info({ result: { user: { password } } })` still get
    // redacted instead of leaking the bcrypt hash.
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      '*.password',
      '*.*.password',
      '*.*.*.password',
      'token',
      '*.token',
      '*.*.token',
      '*.jti',
      '*.*.jti',
      '*.verificationToken',
      '*.passkeyRecoveryCodesHash',
      '*.*.passkeyRecoveryCodesHash',
      '*.MINIO_SECRET_KEY',
      '*.MINIO_ROOT_PASSWORD',
      '*.JWT_SECRET',
      '*.JWT_SECRET_STAFF',
      '*.JWT_SECRET_PORTAL',
      '*.DATABASE_URL',
    ],
    censor: '[REDACTED]',
  },
  ...(usePretty && {
    transport: {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l' },
    },
  }),
});
