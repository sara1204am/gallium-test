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
import { searchBeneficiariesTool } from './search-beneficiaries.js';
import { getBeneficiaryTool } from './get-beneficiary.js';
import { createBeneficiaryTool } from './create-beneficiary.js';
import { askLibraryItemTool } from './ask-library-item.js';
import type { McpToolDef } from './types.js';

export type { ToolHandlerResult, McpToolDef } from './types.js';

export const ALL_TOOLS: McpToolDef[] = [
  searchBeneficiariesTool as McpToolDef,
  getBeneficiaryTool as McpToolDef,
  createBeneficiaryTool as McpToolDef,
  askLibraryItemTool as McpToolDef,
];
