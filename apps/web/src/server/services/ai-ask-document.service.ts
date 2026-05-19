// Cross-library document Q&A (RAG). Unlike library-ask, this searches all
// published chunks the user's office has access to — no specific document ID
// required. Returns answer + per-chunk citations with source document name.
import { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { embed, fmtVector } from '../ai/embedding';
import { llm } from '../ai/client';
import type { AskDocumentInput } from '../http/schemas/ai';

export interface AskDocumentResult {
  answer: string;
  citations: { libraryId: string; libraryName: string; chunkIndex: number; excerpt: string; score: number }[];
  model: string;
}

export async function askDocument(
  ctx: RequestContext,
  roles: string[],
  input: AskDocumentInput,
): Promise<AskDocumentResult> {
  if (!(await enforce(roles, 'library:*', 'read'))) {
    throw new ForbiddenError('library_read_denied');
  }

  const questionVector = await embed(input.question);
  const vectorStr = fmtVector(questionVector);

  type Row = { library_id: string; library_name: string; content: string; score: number; chunk_index: number };

  let rows: Row[];
  if (input.officeId) {
    rows = await ctx.prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT lc.library_id,
               l.name AS library_name,
               lc.content,
               (1 - (lc.embedding <=> ${vectorStr}::vector))::float AS score,
               lc.chunk_index
        FROM   library_chunk lc
        JOIN   library l ON l.id = lc.library_id
        WHERE  l.soft_delete = false
          AND  l.status      = 'published'
          AND  l.office_id   = ${input.officeId}
          AND  lc.embedding  IS NOT NULL
        ORDER  BY lc.embedding <=> ${vectorStr}::vector
        LIMIT  ${input.topK}
      `,
    );
  } else {
    rows = await ctx.prisma.$queryRaw<Row[]>(
      Prisma.sql`
        SELECT lc.library_id,
               l.name AS library_name,
               lc.content,
               (1 - (lc.embedding <=> ${vectorStr}::vector))::float AS score,
               lc.chunk_index
        FROM   library_chunk lc
        JOIN   library l ON l.id = lc.library_id
        WHERE  l.soft_delete = false
          AND  l.status      = 'published'
          AND  lc.embedding  IS NOT NULL
        ORDER  BY lc.embedding <=> ${vectorStr}::vector
        LIMIT  ${input.topK}
      `,
    );
  }

  if (rows.length === 0) {
    return { answer: 'No indexed content found. Documents may still be processing.', citations: [], model: 'none' };
  }

  const context = rows
    .map((r, i) => `[${i + 1}] (${r.library_name}) ${r.content}`)
    .join('\n\n');

  const system = `You are a helpful assistant answering questions from a document knowledge base.
Use ONLY the context passages provided. Cite passage numbers like [1] or [2].
If the answer is not in the context, say so clearly. Be concise.`;

  const user = `Context:\n${context}\n\nQuestion: ${input.question}`;

  const t0 = Date.now();
  const result = await llm().complete({ system, user, maxTokens: 600 });
  const durationMs = Date.now() - t0;

  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        feature: 'ask-document',
        model: result.model,
        inputTokens: result.usage?.inputTokens ?? 0,
        outputTokens: result.usage?.outputTokens ?? 0,
        durationMs,
        status: 'ok',
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'ask-document: prompt log write failed'));

  ctx.logger.info(
    { question: input.question.slice(0, 80), chunks: rows.length, model: result.model },
    'ai.ask-document',
  );

  return {
    answer: result.text,
    citations: rows.map((r) => ({
      libraryId: r.library_id,
      libraryName: r.library_name,
      chunkIndex: r.chunk_index,
      excerpt: r.content.slice(0, 200),
      score: r.score,
    })),
    model: result.model,
  };
}
