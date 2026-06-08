// Embedding service. Used by search and library NL-search in Route Handlers
// (server-side only). Uses the unified AI config (AI_KEY/AI_BASE_URL/
// AI_EMBEDDING_MODEL) via the OpenAI-compatible SDK. Worker has its own copy
// at apps/worker/src/ai/embedding.ts.
import OpenAI, { type ClientOptions } from 'openai';
import { aiEnv } from './env';

const DIMS = 1536;

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    if (!aiEnv.AI_KEY) throw new Error('AI key not configured (set AI_KEY) — required for embeddings');
    const opts: ClientOptions = { apiKey: aiEnv.AI_KEY };
    if (aiEnv.AI_BASE_URL) opts.baseURL = aiEnv.AI_BASE_URL;
    client = new OpenAI(opts);
  }
  return client;
}

/** Embed a single text string. Input is truncated at 8 000 chars. */
export async function embed(text: string): Promise<number[]> {
  const res = await getClient().embeddings.create({
    model: aiEnv.AI_EMBEDDING_MODEL,
    input: text.slice(0, 8000),
    dimensions: DIMS,
  });
  return res.data[0]?.embedding ?? [];
}

/** Embed multiple strings in one API call (max 2 048 inputs per OpenAI batch). */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await getClient().embeddings.create({
    model: aiEnv.AI_EMBEDDING_MODEL,
    input: texts.map((t) => t.slice(0, 8000)),
    dimensions: DIMS,
  });
  return res.data.map((d) => d.embedding);
}

/** Format a number[] as the `[x,y,...]` string pgvector expects. */
export function fmtVector(v: number[]): string {
  return `[${v.join(',')}]`;
}
