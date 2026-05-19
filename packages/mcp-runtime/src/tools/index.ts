// Tool registry. Each tool is a `{name, description, schema, handler}`
// quadruple that the SSE bootstrap wires into `McpServer.tool(...)`.
// All five tools share the same scope conventions:
//   - Office gate: rows are filtered to `ctx.officeIds`; admins (with `*`
//     in officeIds) skip the filter.
//   - Casbin: tools requiring writes call `enforce(roles, resource, action)`
//     before doing anything destructive; failures raise McpForbiddenError.
//   - Audit: every call writes an ai_prompt_log row with surface=mcp-runtime.
//   - Rate limit: applied at the SSE transport BEFORE tool dispatch, so this
//     file does not call `consume()` itself.
import type { ZodRawShape } from 'zod';
import type { McpContext } from '../types.js';
import { searchBeneficiariesTool } from './search-beneficiaries.js';
import { getBeneficiaryTool } from './get-beneficiary.js';
import { createBeneficiaryTool } from './create-beneficiary.js';
import { runReportTool } from './run-report.js';
import { askLibraryItemTool } from './ask-library-item.js';

export interface ToolHandlerResult {
  /** Plain string the MCP server packs into `{ content: [{ type: 'text', text }] }`. */
  text: string;
  /** Optional structured payload — JSON-serialised next to the text content. */
  structured?: unknown;
}

// `Args` is loosely typed (Record-y) so the SDK's `McpServer.tool(...)`
// overload can swallow our handlers without TS2589 chains. Each tool file
// keeps its own strict Zod schema for runtime validation; the looseness
// only lives at the registry boundary.
export interface McpToolDef<Args extends ZodRawShape = ZodRawShape> {
  name: string;
  description: string;
  schema: Args;
  acl?: { resource: string; action: string };
  // biome-ignore lint/suspicious/noExplicitAny: MCP SDK args are dynamic
  handler: (ctx: McpContext, args: any) => Promise<ToolHandlerResult>;
}

export const ALL_TOOLS: McpToolDef[] = [
  searchBeneficiariesTool as McpToolDef,
  getBeneficiaryTool as McpToolDef,
  createBeneficiaryTool as McpToolDef,
  runReportTool as McpToolDef,
  askLibraryItemTool as McpToolDef,
];
