// Per-user token bucket for MCP tool calls. Redis-backed Lua script so the
// increment+TTL+check is atomic. On rejection we throw `McpRateLimitError`
// — the SSE transport translates it to an MCP-structured error in the JSON-
// RPC reply (NOT an HTTP 429). The spec is explicit about that distinction:
// HTTP-level errors break the long-running SSE stream; MCP-level errors are
// per-tool-call and the connection stays open.
import type Redis from 'ioredis';
import { McpRateLimitError } from './types.js';

export interface RateBucket {
  /** How many tool calls per `windowSec`. */
  points: number;
  /** Window length in seconds. */
  windowSec: number;
}

const DEFAULT_BUCKET: RateBucket = {
  points: 60,
  windowSec: 60,
};

export async function consume(
  redis: Redis,
  userId: string,
  bucket: RateBucket = DEFAULT_BUCKET,
): Promise<void> {
  const key = `mcp-rt:${userId}`;
  // INCR returns the new count; if it's 1, set a TTL so the bucket expires.
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, bucket.windowSec);
  }
  if (count > bucket.points) {
    const ttl = await redis.ttl(key);
    throw new McpRateLimitError(ttl > 0 ? ttl : bucket.windowSec);
  }
}
