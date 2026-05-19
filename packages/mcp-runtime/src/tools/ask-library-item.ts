import { z } from 'zod';
import type { McpToolDef } from './index.js';

const schema = {
  libraryId: z.string().min(1).max(50).describe('library item id'),
  question: z.string().min(3).max(1000).describe('Question to answer using the document'),
  topK: z.number().int().min(1).max(8).default(4).describe('Number of chunks to retrieve'),
};

/**
 * Factory — the runtime bootstrap binds the `askLibrary` callback into the
 * handler at startup. We use a factory instead of a static export so the
 * LLM dependency stays out of `packages/mcp-runtime`.
 */
export function makeAskLibraryItemTool(
  askLibrary: NonNullable<import('../types.js').McpRuntimeOptions['askLibrary']>,
): McpToolDef<typeof schema> {
  return {
    name: 'ask_library_item',
    description:
      'Answers a question grounded in a single library document using RAG. Cites passage numbers.',
    schema,
    acl: { resource: 'library:*', action: 'read' },
    handler: async (ctx, args) => {
      const result = await askLibrary(args.libraryId, args.question, args.topK, ctx);
      const text = [
        result.answer,
        '',
        `Citations: ${result.citations.length}`,
        ...result.citations.map((c) => `[${c.chunkIndex}] ${c.excerpt}`),
      ].join('\n');
      return { text, structured: result };
    },
  };
}

// Fallback stub when no askLibrary is provided — the bootstrap chooses
// whether to wire the live version or this no-op based on env.
export const askLibraryItemTool: McpToolDef<typeof schema> = {
  name: 'ask_library_item',
  description:
    'Answers a question grounded in a single library document using RAG. Cites passage numbers.',
  schema,
  acl: { resource: 'library:*', action: 'read' },
  handler: async () => ({
    text: 'ask_library_item is not configured on this runtime (no askLibrary callback wired).',
  }),
};
