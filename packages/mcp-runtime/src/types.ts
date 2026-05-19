// MCP runtime — shared types.
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import type pino from 'pino';

/**
 * Per-call context. `apps/worker/src/mcp-runtime.ts` builds one of these on
 * every authenticated SSE connection and passes it into every tool handler.
 */
export interface McpContext {
  userId: string;
  email: string;
  roles: string[];
  officeIds: string[];
  prisma: PrismaClient;
  redis: Redis;
  logger: pino.Logger;
}

export interface McpRuntimeOptions {
  prisma: PrismaClient;
  redis: Redis;
  logger: pino.Logger;
  /**
   * Acl gate. Should match the web-app's Casbin `enforce(roles, resource, action)`
   * — wired explicitly so this package stays free of a server-only import.
   */
  enforce: (roles: string[], resource: string, action: string) => Promise<boolean>;
  /**
   * JWT verification. The web app's `verifyAccessToken` is the canonical
   * implementation; pass it here so the runtime doesn't duplicate it.
   */
  verifyAccessToken: (token: string) => Promise<{ sub: string; email: string; roles: string[]; officeIds: string[] }>;
  /**
   * Optional capability check (`ai.mcp-runtime`). Returning false from this
   * makes the runtime return 403 on `GET /mcp` and skip the handshake.
   */
  isCapabilityEnabled?: (key: string) => Promise<boolean>;
  /**
   * Library RAG dependency — injected by the worker bootstrap which owns
   * the LLM/embedding clients. The MCP runtime package itself stays free of
   * provider SDKs so it can be reused outside the worker.
   */
  askLibrary?: (libraryId: string, question: string, topK: number, ctx: McpContext) => Promise<{
    answer: string;
    citations: Array<{ chunkIndex: number; excerpt: string; score: number }>;
    model: string;
  }>;
}

/** MCP-structured error returned from a tool when the user hits a rate cap. */
export class McpRateLimitError extends Error {
  constructor(public readonly retryAfterSec: number) {
    super(`rate_limited (retry in ${retryAfterSec}s)`);
    this.name = 'McpRateLimitError';
  }
}

/** MCP-structured error returned when Casbin denies a tool. */
export class McpForbiddenError extends Error {
  constructor(public readonly resource: string, public readonly action: string) {
    super(`forbidden: ${resource}#${action}`);
    this.name = 'McpForbiddenError';
  }
}
