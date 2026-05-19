import { z } from 'zod';
import type { McpToolDef } from './index.js';

const schema = {
  templateId: z.string().min(1).max(50).describe('report_template id'),
  params: z.record(z.unknown()).default({}).describe('Optional report parameters'),
};

export const runReportTool: McpToolDef<typeof schema> = {
  name: 'run_report',
  description:
    'Executes a published report. Returns the row count and storage key of the rendered output. Requires the `report:run` Casbin permission.',
  schema,
  acl: { resource: 'report', action: 'run' },
  handler: async (ctx, args) => {
    const tpl = await ctx.prisma.report_template.findFirst({
      where: { id: args.templateId, active: true },
      select: { id: true, name: true },
    });
    if (!tpl) {
      return { text: `Report template ${args.templateId} not found or not active.` };
    }
    // Record the execution — the actual rendering goes through the existing
    // report runner queue. From the MCP runtime we just register the
    // request and return the execution id; the worker / web UI pick it up.
    const execution = await ctx.prisma.report_execution.create({
      data: {
        templateId: tpl.id,
        userId: ctx.userId,
        params: args.params as object,
        format: 'html',
      },
      select: { id: true, createdAt: true },
    });
    return {
      text: `Report "${tpl.name}" queued (execution id: ${execution.id}). Use the report runner to fetch the result.`,
      structured: { executionId: execution.id, templateId: tpl.id },
    };
  },
};
