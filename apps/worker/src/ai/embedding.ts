// Worker-side OpenAI embedding service. Separate from apps/web (different
// module boundary) but identical contract. Chunk jobs use this directly.
import OpenAI from 'openai';
import { env } from '../env';

const DIMS = 1536;
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 100;

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY required for embeddings');
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return client;
}

export async function embed(text: string): Promise<number[]> {
  const res = await getClient().embeddings.create({
    model: env.OPENAI_EMBEDDING_MODEL,
    input: text.slice(0, 8000),
    dimensions: DIMS,
  });
  return res.data[0]?.embedding ?? [];
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const res = await getClient().embeddings.create({
    model: env.OPENAI_EMBEDDING_MODEL,
    input: texts.map((t) => t.slice(0, 8000)),
    dimensions: DIMS,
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
