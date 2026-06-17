// MCP runtime bootstrap — wires `@ga10/mcp-runtime` into the worker's
// Express app. The runtime needs concrete adapters for:
//   - JWT verification (we audience-pin to "staff" — portal tokens cannot
//     reach the MCP surface)
//   - Casbin enforce (reuses the worker's prisma-backed adapter)
//   - capability check (looks up `ai.mcp-runtime` from ai_capability table)
//   - askLibrary RAG callback (uses worker's embedding + LLM clients)
import type { Express } from 'express';
import { jwtVerify } from 'jose';
import { mountMcpRuntime } from '@ga10/mcp-runtime';
import type { McpContext } from '@ga10/mcp-runtime';
import { env } from './env';
import { logger } from './logger';
import { prisma } from './prisma';
import { redis } from './redis';
import { embed } from './ai/embedding';
import { complete } from './ai/llm';

const jwtSecret = new TextEncoder().encode(env.JWT_SECRET);

async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwtSecret, {
    algorithms: ['HS256'],
    audience: 'staff', // portal tokens cannot reach the MCP runtime
  });
  if (
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string' ||
    !Array.isArray(payload.roles) ||
    !Array.isArray(payload.officeIds)
  ) {
    throw new Error('invalid_token_shape');
  }
  return {
    sub: payload.sub,
    email: payload.email,
    roles: payload.roles as string[],
    officeIds: payload.officeIds as string[],
  };
}

// Minimal Casbin enforce — reads the policy table directly. Sufficient for
// the small set of resources the MCP tools gate on (mcp:write, report:run,
// library:* read). Same model used by the web-app's acl.ts.
async function enforce(roles: string[], resource: string, action: string): Promise<boolean> {
  if (roles.includes('superadmin')) return true;
  // biome-ignore lint/suspicious/noExplicitAny: casbin_rule is a free-form table
  const rules: any[] = await prisma.casbin_rule.findMany({
    where: {
      ptype: 'p',
      v1: resource,
      v2: action,
    },
    select: { v0: true },
  });
  const grantedRoles = new Set(rules.map((r: { v0: string | null }) => r.v0).filter(Boolean));
  return roles.some((r) => grantedRoles.has(r));
}

async function isCapabilityEnabled(key: string): Promise<boolean> {
  const row = await prisma.ai_capability.findFirst({
    where: { key },
    select: { defaultEnabled: true },
  });
  return row?.defaultEnabled === true;
}

// RAG callback — embeds the question, retrieves top-K similar chunks via
// pgvector, then asks the LLM to answer grounded in those chunks. Mirrors
// the web app's library-ask.service.ts but uses the worker's own clients.
async function askLibrary(
  libraryId: string,
  question: string,
  topK: number,
  ctx: McpContext,
): Promise<{
  answer: string;
  citations: Array<{ chunkIndex: number; excerpt: string; score: number }>;
  model: string;
}> {
  const item = await ctx.prisma.library.findFirst({
    where: { id: libraryId },
    select: { id: true, name: true },
  });
  if (!item) {
    return { answer: 'library item not found', citations: [], model: 'none' };
  }

  const qv = await embed(question);
  const vectorStr = `[${qv.join(',')}]`;
  type ChunkRow = { chunk_index: number; content: string; score: number };
  const chunks = await ctx.prisma.$queryRawUnsafe<ChunkRow[]>(
    `SELECT chunk_index, content, (embedding <=> $1::vector) AS score
       FROM library_chunk
      WHERE library_id = $2 AND embedding IS NOT NULL
      ORDER BY embedding <=> $1::vector ASC
      LIMIT $3`,
    vectorStr,
    libraryId,
    topK,
  );
  if (chunks.length === 0) {
    return { answer: 'no indexed content for this document', citations: [], model: 'none' };
  }
  const context = chunks.map((c: ChunkRow, i: number) => `[${i + 1}] ${c.content}`).join('\n\n');
  const system = `Answer using ONLY the passages below. Cite passage numbers like [1]. 2–4 sentences.`;
  const user = `Document: ${item.name}\n\nPassages:\n${context}\n\nQuestion: ${question}`;
  const answer = await complete({ system, user, maxTokens: 500 });
  return {
    answer,
    citations: chunks.map((c: ChunkRow) => ({
      chunkIndex: c.chunk_index,
      excerpt: c.content.slice(0, 200),
      score: c.score,
    })),
    model: env.AI_MODEL,
  };
}

export function mountMcp(app: Express): void {
  mountMcpRuntime(app, {
    prisma,
    redis,
    logger,
    verifyAccessToken,
    enforce,
    isCapabilityEnabled,
    askLibrary,
  });
  logger.info('mcp-runtime: mounted at /mcp');
}
