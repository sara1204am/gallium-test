// @ts-nocheck — MCP SDK Zod schema inference creates types too deep for tsc
// (TS2589 chain on McpServer.tool overloads). Mirrors packages/mcp/src/server.ts.
//
// MCP runtime — public entrypoint. Exports a `mountMcpRuntime(app, opts)`
// helper the host (apps/worker) calls to install:
//   GET /mcp       — SSE stream (handshake + server-to-client messages)
//   POST /mcp      — JSON-RPC messages from the client
// The MCP SDK `SSEServerTransport` owns both sides of the protocol.
import type { Express, Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import type { McpContext, McpRuntimeOptions } from './types.js';
import { McpForbiddenError, McpRateLimitError } from './types.js';
import { ALL_TOOLS, type McpToolDef } from './tools/index.js';
import { makeAskLibraryItemTool } from './tools/ask-library-item.js';
import { consume } from './rate-limit.js';
import { logMcpCall } from './audit.js';

export type { McpContext, McpRuntimeOptions } from './types.js';
export { McpForbiddenError, McpRateLimitError } from './types.js';

const SSE_PATH = '/mcp';
const POST_PATH = '/mcp/messages';

interface ActiveSession {
  transport: InstanceType<typeof SSEServerTransport>;
  context: McpContext;
}

export function mountMcpRuntime(app: Express, opts: McpRuntimeOptions): void {
  const { prisma, redis, logger, enforce, verifyAccessToken, isCapabilityEnabled, askLibrary } = opts;

  // Active SSE sessions keyed by the MCP-assigned sessionId. The POST
  // handler looks up the right transport so multiple Claude Desktop clients
  // can hold simultaneous connections.
  const sessions = new Map<string, ActiveSession>();

  // Build the tool list once at boot. The askLibrary callback gets bound
  // here if the host provided one; otherwise the stub returns a friendly
  // not-configured message.
  const tools: McpToolDef[] = ALL_TOOLS.map((t) =>
    t.name === 'ask_library_item' && askLibrary ? (makeAskLibraryItemTool(askLibrary) as McpToolDef) : t,
  );

  async function authenticate(req: Request): Promise<McpContext | null> {
    const header = req.header('authorization') ?? '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) return null;
    try {
      const claims = await verifyAccessToken(match[1]!);
      return {
        userId: claims.sub,
        email: claims.email,
        roles: claims.roles,
        officeIds: claims.officeIds,
        prisma,
        redis,
        logger: logger.child({ surface: 'mcp-runtime', userId: claims.sub }),
      };
    } catch (err) {
      logger.debug({ err }, 'mcp-runtime: bearer verify failed');
      return null;
    }
  }

  app.get(SSE_PATH, async (req: Request, res: Response) => {
    if (isCapabilityEnabled && !(await isCapabilityEnabled('ai.mcp-runtime'))) {
      res.status(403).json({ error: 'ai.mcp-runtime disabled' });
      return;
    }
    const context = await authenticate(req);
    if (!context) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    // SSEServerTransport handles the HTTP SSE handshake. POST_PATH is the
    // URL the client should send subsequent JSON-RPC messages to.
    const transport = new SSEServerTransport(POST_PATH, res);
    const sessionId = transport.sessionId;
    const server = new McpServer({
      name: 'ga10-mcp-runtime',
      version: '0.1.0',
    });

    for (const tool of tools) {
      // We wrap the SDK's handler so we can hook rate-limit, ACL, and audit
      // around every call uniformly.
      server.tool(tool.name, tool.description, tool.schema, async (rawArgs: unknown) => {
        const t0 = Date.now();
        try {
          await consume(redis, context.userId);
          if (tool.acl) {
            const allowed = await enforce(context.roles, tool.acl.resource, tool.acl.action);
            if (!allowed) throw new McpForbiddenError(tool.acl.resource, tool.acl.action);
          }
          const result = await tool.handler(context, rawArgs as never);
          logMcpCall(prisma, logger, {
            userId: context.userId,
            officeId: context.officeIds[0],
            feature: `mcp.${tool.name}`,
            durationMs: Date.now() - t0,
            status: 'ok',
          });
          return {
            content: [{ type: 'text', text: result.text }],
            ...(result.structured ? { structuredContent: result.structured } : {}),
          };
        } catch (err) {
          logMcpCall(prisma, logger, {
            userId: context.userId,
            officeId: context.officeIds[0],
            feature: `mcp.${tool.name}`,
            durationMs: Date.now() - t0,
            status: 'error',
          });
          if (err instanceof McpRateLimitError) {
            return {
              content: [{ type: 'text', text: `rate_limited: retry in ${err.retryAfterSec}s` }],
              isError: true,
            };
          }
          if (err instanceof McpForbiddenError) {
            return {
              content: [{ type: 'text', text: `forbidden: ${err.resource}#${err.action}` }],
              isError: true,
            };
          }
          context.logger.error({ err, tool: tool.name }, 'mcp-runtime: tool failed');
          return {
            content: [{ type: 'text', text: `error: tool ${tool.name} failed` }],
            isError: true,
          };
        }
      });
    }

    await server.connect(transport);
    sessions.set(sessionId, { transport, context });
    logger.info({ sessionId, userId: context.userId }, 'mcp-runtime: session opened');

    res.on('close', () => {
      sessions.delete(sessionId);
      logger.info({ sessionId }, 'mcp-runtime: session closed');
    });
  });

  app.post(POST_PATH, async (req: Request, res: Response) => {
    const sessionId = req.query.sessionId as string | undefined;
    const session = sessionId ? sessions.get(sessionId) : undefined;
    if (!session) {
      res.status(400).json({ error: 'invalid_session' });
      return;
    }
    // The SDK reads the JSON-RPC message from the request body and routes
    // it through the transport (which dispatches the right tool handler).
    await session.transport.handlePostMessage(req, res);
  });
}
