// Worker-side embedding service. Uses the unified AI config (AI_KEY/
// AI_BASE_URL/AI_EMBEDDING_MODEL) via the OpenAI-compatible SDK. Separate from
// apps/web (different module boundary) but identical contract.
import OpenAI, { type ClientOptions } from 'openai';
import { env } from '../env';

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 100;

let client: OpenAI | null = null;

// Dedicated embedding client — embeddings may use a different provider than chat
// (AI_EMBEDDING_KEY/BASE_URL), each falling back to the shared AI_* config.
function getClient(): OpenAI {
  if (!client) {
    if (!env.AI_EMBEDDING_KEY) {
      throw new Error('Embedding key not configured (set AI_EMBEDDING_KEY or AI_KEY)');
    }
    const opts: ClientOptions = { apiKey: env.AI_EMBEDDING_KEY };
    if (env.AI_EMBEDDING_BASE_URL) opts.baseURL = env.AI_EMBEDDING_BASE_URL;
    client = new OpenAI(opts);
  }
  return client;
}

export async function embed(text: string): Promise<number[]> {
  const res = await getClient().embeddings.create({
    model: env.AI_EMBEDDING_MODEL,
    input: text.slice(0, 8000),
    dimensions: env.AI_EMBEDDING_DIMS,
  });
  return res.data[0]?.embedding ?? [];
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await getClient().embeddings.create({
    model: env.AI_EMBEDDING_MODEL,
    input: texts.map((t) => t.slice(0, 8000)),
    dimensions: env.AI_EMBEDDING_DIMS,
  });
  return res.data.map((d) => d.embedding);
}

export function fmtVector(v: number[]): string {
  return `[${v.join(',')}]`;
}

/** Split text into overlapping chunks for RAG indexing. */
export function chunkText(text: string): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + CHUNK_SIZE));
    start += CHUNK_SIZE - CHUNK_OVERLAP;
  }
  return chunks.filter((c) => c.trim().length > 20);
}
