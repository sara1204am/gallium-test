// OpenAI embedding service. Used by search and library NL-search in Route
// Handlers (server-side only). Worker has its own copy at apps/worker/src/ai/embedding.ts.
import OpenAI from 'openai';
import { aiEnv } from './env';

const DIMS = 1536;

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    if (!aiEnv.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY required for embeddings');
    client = new OpenAI({ apiKey: aiEnv.OPENAI_API_KEY });
  }
  return client;
}

/** Embed a single text string. Input is truncated at 8 000 chars. */
export async function embed(text: string): Promise<number[]> {
  const res = await getClient().embeddings.create({
    model: aiEnv.OPENAI_EMBEDDING_MODEL,
    input: text.slice(0, 8000),
    dimensions: DIMS,
  });
  return res.data[0]?.embedding ?? [];
}

/** Embed multiple strings in one API call (max 2 048 inputs per OpenAI batch). */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await getClient().embeddings.create({
    model: aiEnv.OPENAI_EMBEDDING_MODEL,
    input: texts.map((t) => t.slice(0, 8000)),
    dimensions: DIMS,
  });
  return res.data.map((d) => d.embedding);
}

/** Format a number[] as the `[x,y,...]` string pgvector expects. */
export function fmtVector(v: number[]): string {
  return `[${v.join(',')}]`;
}
