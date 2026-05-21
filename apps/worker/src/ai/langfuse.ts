// Mirror of apps/web/src/server/ai/langfuse.ts — same env-driven null-safe
// pattern but uses the worker logger. Returns null when keys are not set so
// callers can skip tracing gracefully in dev/test.
import { Langfuse } from 'langfuse';
import { logger } from '../logger';

let _client: Langfuse | null = null;

export function getLangfuse(): Langfuse | null {
  if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return null;
  if (!_client) {
    try {
      _client = new Langfuse({
        publicKey: process.env.LANGFUSE_PUBLIC_KEY,
        secretKey: process.env.LANGFUSE_SECRET_KEY,
        baseUrl: process.env.LANGFUSE_HOST ?? 'http://localhost:3010',
        flushInterval: 5000,
      });
    } catch (err) {
      logger.warn({ err }, 'langfuse: failed to initialize client');
      return null;
    }
  }
  return _client;
}
