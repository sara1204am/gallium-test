import { embed } from './embedding';
import { redis } from '../redis';

const CACHE_KEY = 'ai:semantic:cache';
const SIMILARITY_THRESHOLD = 0.95;
const TTL_MS = 3_600_000;
const MAX_ENTRIES = 200;

interface CacheEntry {
  embedding: number[];
  response: string;
  ts: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    magA += ai * ai;
    magB += bi * bi;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export async function semanticCacheLookup(query: string): Promise<string | null> {
  const queryEmbedding = await embed(query);
  const all = await redis.hgetall(CACHE_KEY);
  const now = Date.now();

  for (const [, raw] of Object.entries(all)) {
    let entry: CacheEntry;
    try {
      entry = JSON.parse(raw) as CacheEntry;
    } catch {
      continue;
    }
    if (now - entry.ts > TTL_MS) continue;
    if (cosineSimilarity(queryEmbedding, entry.embedding) >= SIMILARITY_THRESHOLD) {
      return entry.response;
    }
  }

  return null;
}

export async function semanticCacheStore(query: string, response: string): Promise<void> {
  const embedding = await embed(query);

  const count = await redis.hlen(CACHE_KEY);
  if (count >= MAX_ENTRIES) {
    const all = await redis.hgetall(CACHE_KEY);
    const entries = Object.entries(all)
      .map(([k, v]) => {
        try {
          return [k, JSON.parse(v) as CacheEntry] as const;
        } catch {
          return [k, { ts: 0, embedding: [], response: '' }] as const;
        }
      })
      .sort(([, a], [, b]) => a.ts - b.ts);
    const toRemove = entries.slice(0, Math.floor(MAX_ENTRIES / 4)).map(([k]) => k);
    if (toRemove.length > 0) await redis.hdel(CACHE_KEY, ...toRemove);
  }

  const id = crypto.randomUUID();
  const entry: CacheEntry = { embedding, response, ts: Date.now() };
  await redis.hset(CACHE_KEY, id, JSON.stringify(entry));
}
