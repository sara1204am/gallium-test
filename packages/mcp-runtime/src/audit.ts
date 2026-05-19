// Fire-and-forget ai_prompt_log writer. Tool calls always write here with
// `surface: "mcp-runtime"` so cost dashboards can attribute MCP spend
// distinctly from web/portal surfaces.
import type { PrismaClient } from '@prisma/client';
import type pino from 'pino';

export interface AuditEntry {
  userId: string;
  officeId?: string;
  feature: string; // e.g. 'mcp.search_beneficiaries'
  durationMs: number;
  status: 'ok' | 'error';
  inputTokens?: number;
  outputTokens?: number;
}

export function logMcpCall(prisma: PrismaClient, logger: pino.Logger, entry: AuditEntry): void {
  prisma.ai_prompt_log
    .create({
      data: {
        userId: entry.userId,
        officeId: entry.officeId,
        feature: entry.feature,
        surface: 'mcp-runtime',
        model: 'mcp',
        inputTokens: entry.inputTokens ?? 0,
        outputTokens: entry.outputTokens ?? 0,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => logger.warn({ err }, 'mcp-runtime: ai_prompt_log write failed'));
}
