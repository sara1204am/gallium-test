import { Langfuse } from 'langfuse';

let _client: Langfuse | null = null;

// Returns null when LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY are not set so
// callers can skip gracefully in dev/test without env vars configured.
export function getLangfuse(): Langfuse | null {
  if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return null;
  if (!_client) {
    _client = new Langfuse({
      publicKey: process.env.LANGFUSE_PUBLIC_KEY,
      secretKey: process.env.LANGFUSE_SECRET_KEY,
      baseUrl: process.env.LANGFUSE_HOST ?? 'http://localhost:3010',
      flushInterval: 5000,
    });
  }
  return _client;
}
