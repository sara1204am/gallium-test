// RAG Q&A service for library documents.
// Flow: embed question → find similar chunks → build context → LLM answer → log.
import type { RequestContext } from '../http/context';
import { readPrisma } from '../db/read-client';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { embed, fmtVector } from '../ai/embedding';
import { llm } from '../ai/client';
import { findItemById, logAccess } from '../repositories/library.repository';
import { findSimilarChunks, findRelatedLibraryItems } from '../repositories/library-chunk.repository';
import type { LibraryAskInput } from '../http/schemas/library';

export interface AskStreamResult {
  citations: { chunkIndex: number; excerpt: string; score: number }[];
  stream?: AsyncIterable<string>;
  error?: string;
}

export interface RelatedItem {
  id: string;
  name: string;
  score: number;
}

export async function askLibraryItem(
  ctx: RequestContext,
  roles: string[],
  libraryId: string,
  input: LibraryAskInput,
): Promise<AskStreamResult> {
  if (!(await enforce(roles, 'library:*', 'read'))) {
    throw new ForbiddenError('library_read_denied');
  }

  // Multitenancy (SEC-01): resolve the item inside the caller's office scope so
  // a scoped user can't run RAG Q&A over an out-of-office document.
  const officeIds = await resolveOfficeScope(ctx, 'library:*');
  const item = await findItemById(ctx.prisma, libraryId, { officeIds });
  if (!item) throw new NotFoundError('library_not_found');

  const lastUserMessage = input.messages.slice().reverse().find((m) => m.role === 'user');
  const question = lastUserMessage?.content || '';

  const questionVector = await embed(question);
  const vectorStr = fmtVector(questionVector);

  const chunks = await findSimilarChunks(readPrisma(ctx), {
    libraryId,
    vectorStr,
    limit: input.topK,
  });

  if (chunks.length === 0) {
    return {
      error: 'No indexed content found for this document. It may still be processing.',
      citations: [],
    };
  }

  const context = chunks
    .map((c, i) => `[${i + 1}] ${c.content}`)
    .join('\n\n');

  const system = `You are a helpful assistant answering questions about a document called "${item.name}".
Use ONLY the context passages provided. If the answer is not in the context, say so clearly.
Cite the passage number(s) like [1] or [2] when referencing specific content.
Be concise — 2–4 sentences maximum unless a longer answer is warranted by the question.`;

  const user = `Context:\n${context}\n\nConversation History:\n${input.messages
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n\n')}`;

  const stream = llm().stream({ system, user, maxTokens: 600 });

  await logAccess(ctx.prisma, {
    libraryId,
    ipAddress: ctx.ip,
    actionType: 'ai-ask',
  }).catch((err) => ctx.logger.warn({ err, libraryId }, 'library-ask: log failed'));

  ctx.logger.info(
    { libraryId, question: question.slice(0, 80), chunks: chunks.length },
    'library.ask',
  );

  return {
    citations: chunks.map((c) => ({ chunkIndex: c.chunkIndex, excerpt: c.content.slice(0, 200), score: c.score })),
    stream,
  };
}

export async function getRelatedItems(
  ctx: RequestContext,
  roles: string[],
  libraryId: string,
): Promise<RelatedItem[]> {
  if (!(await enforce(roles, 'library:*', 'read'))) {
    throw new ForbiddenError('library_read_denied');
  }

  // Multitenancy (SEC-01): gate the item by the caller's office scope before
  // surfacing its existence/name and related items.
  const officeIds = await resolveOfficeScope(ctx, 'library:*');
  const item = await findItemById(ctx.prisma, libraryId, { officeIds });
  if (!item) throw new NotFoundError('library_not_found');

  // Fetch the item's embedding via raw SQL (Prisma can't read Unsupported fields).
  type EmbRow = { embedding: string | null };
  const [embRow] = await readPrisma(ctx).$queryRaw<EmbRow[]>`
    SELECT embedding::text FROM library WHERE id = ${libraryId}
  `;

  if (!embRow?.embedding) return [];

  return findRelatedLibraryItems(readPrisma(ctx), {
    libraryId,
    vectorStr: embRow.embedding,
    limit: 5,
    officeId: item.officeId ?? undefined,
  });
}
