// Unified AI configuration (single provider-agnostic surface).
//
// One model + key + base URL drives EVERY AI call in the app. Any
// OpenAI-compatible endpoint works (OpenAI, OpenRouter, opencode zen, Azure,
// Groq, Together, a local llama server, Anthropic's OpenAI-compat gateway …):
//
//   AI_MODEL=gpt-5-nano
//   AI_KEY=sk-proj-...
//   AI_BASE_URL=https://opencode.ai/zen/v1
//   AI_EMBEDDING_MODEL=text-embedding-3-small
//
// Backward compatibility: if the new `AI_*` vars are absent we fall back to the
// legacy `OPENAI_*` / `ANTHROPIC_*` vars so existing deployments keep working
// without an .env change. New code should read the canonical `AI_*` fields.
import { z } from 'zod';

// A base URL may be pasted as a full endpoint (".../v1/chat/completions" or
// ".../v1/responses"); the OpenAI SDK wants the base (".../v1"). Normalize by
// stripping a known endpoint suffix and any trailing slash.
function normalizeBaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let url = raw.trim();
  if (!url) return undefined;
  url = url.replace(/\/(chat\/completions|responses|completions|embeddings)\/?$/i, '');
  url = url.replace(/\/+$/, '');
  return url || undefined;
}

function firstNonEmpty(...vals: Array<string | undefined>): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return undefined;
}

const schema = z
  .object({
    // Canonical (preferred).
    AI_MODEL: z.string().optional(),
    AI_KEY: z.string().optional(),
    AI_BASE_URL: z.string().optional(),
    AI_EMBEDDING_MODEL: z.string().optional(),
    // Vision (multimodal) override. The unified `AI_MODEL` may point at a
    // text-only model (e.g. DeepSeek), which rejects `image_url` content parts.
    // These let document recognition route to a multimodal model/endpoint
    // independently; each falls back to its `AI_*` counterpart when unset.
    AI_VISION_MODEL: z.string().optional(),
    AI_VISION_KEY: z.string().optional(),
    AI_VISION_BASE_URL: z.string().optional(),
    // Embedding override. Embeddings often live on a different provider than chat
    // (e.g. chat via a gateway, embeddings via Google AI Studio). Each falls back
    // to its `AI_*` counterpart when unset. Dims must match the search_index
    // pgvector column (1536).
    AI_EMBEDDING_KEY: z.string().optional(),
    AI_EMBEDDING_BASE_URL: z.string().optional(),
    AI_EMBEDDING_DIMS: z.coerce.number().int().positive().default(1536),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
    // Reasoning-capable models (gpt-5-*, o-series) consume "thinking" tokens
    // before producing output; cap at 2000 so short responses don't get
    // truncated to empty. Non-reasoning models barely use 200 of this.
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(2000),
    // Legacy fallbacks (deprecated — kept so old .env files still resolve).
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_BASE_URL: z.string().optional(),
    OPENAI_MODEL: z.string().optional(),
    OPENAI_EMBEDDING_MODEL: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().optional(),
  })
  .transform((e) => {
    const model = firstNonEmpty(e.AI_MODEL, e.OPENAI_MODEL, e.ANTHROPIC_MODEL) ?? 'gpt-4o-mini';
    const key = firstNonEmpty(e.AI_KEY, e.OPENAI_API_KEY, e.ANTHROPIC_API_KEY);
    const baseUrl = normalizeBaseUrl(firstNonEmpty(e.AI_BASE_URL, e.OPENAI_BASE_URL));
    const embeddingModel =
      firstNonEmpty(e.AI_EMBEDDING_MODEL, e.OPENAI_EMBEDDING_MODEL) ?? 'text-embedding-3-small';
    // Vision config falls back to the unified text config when not set, so a
    // deployment with a multimodal `AI_MODEL` needs no extra vars.
    const visionModel = firstNonEmpty(e.AI_VISION_MODEL) ?? model;
    const visionKey = firstNonEmpty(e.AI_VISION_KEY) ?? key;
    const visionBaseUrl = normalizeBaseUrl(firstNonEmpty(e.AI_VISION_BASE_URL)) ?? baseUrl;
    const embeddingKey = firstNonEmpty(e.AI_EMBEDDING_KEY) ?? key;
    const embeddingBaseUrl = normalizeBaseUrl(firstNonEmpty(e.AI_EMBEDDING_BASE_URL)) ?? baseUrl;
    return {
      AI_MODEL: model,
      AI_KEY: key,
      AI_BASE_URL: baseUrl,
      AI_EMBEDDING_MODEL: embeddingModel,
      AI_EMBEDDING_KEY: embeddingKey,
      AI_EMBEDDING_BASE_URL: embeddingBaseUrl,
      AI_EMBEDDING_DIMS: e.AI_EMBEDDING_DIMS,
      AI_VISION_MODEL: visionModel,
      AI_VISION_KEY: visionKey,
      AI_VISION_BASE_URL: visionBaseUrl,
      AI_TIMEOUT_MS: e.AI_TIMEOUT_MS,
      AI_MAX_OUTPUT_TOKENS: e.AI_MAX_OUTPUT_TOKENS,
    };
  });

export type AiEnv = z.infer<typeof schema>;

// Parsed lazily so the Next.js build phase (which imports this module without
// runtime env vars) doesn't throw before any request is served.
let _cache: AiEnv | undefined;
function getAiEnv(): AiEnv {
  if (!_cache) _cache = schema.parse(process.env);
  return _cache;
}

export const aiEnv: AiEnv = new Proxy({} as AiEnv, {
  get: (_t, key) => getAiEnv()[key as keyof AiEnv],
});

/** True when an AI key is configured. AI features degrade gracefully when false. */
export function hasAiKey(): boolean {
  return Boolean(getAiEnv().AI_KEY);
}
