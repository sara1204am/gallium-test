// Tool registry contract types, extracted from the barrel (`index.ts`) so the
// individual tool files can import `McpToolDef` without forming an
// index ↔ tool import cycle.
import type { ZodRawShape } from 'zod';
import type { McpContext } from '../types.js';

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
