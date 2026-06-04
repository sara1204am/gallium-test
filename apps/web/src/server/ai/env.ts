// Zod-validated AI env. Separate from `src/server/env.ts` for the same
// reason storage/env.ts is separate: keeps the main env file lean and
// the AI module self-contained (you can move it to its own package later
// without untangling unrelated keys).
import { z } from 'zod';

const schema = z.object({
  AI_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),
  AI_MODEL: z.string().min(1).default('gpt-4o-mini'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  // Vision (multimodal) recognition is much slower than text completions — a
  // full-page document routinely takes 20-40s — so it gets its own, longer
  // timeout instead of the general one (which stays tuned for text).
  AI_VISION_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  // Reasoning-capable models (gpt-5-*, o-series) consume "thinking" tokens
  // before producing output; cap at 2000 so short responses don't get
  // truncated to empty. Non-reasoning models barely use 200 of this.
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(2000),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().optional(),
  OPENAI_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),
  OPENAI_EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
});

// Parsed lazily so Next.js build phase (which imports this module without
// runtime env vars) doesn't throw before any request is served.
let _cache: z.infer<typeof schema> | undefined;
function getAiEnv(): z.infer<typeof schema> {
  if (!_cache) _cache = schema.parse(process.env);
  return _cache;
}

export const aiEnv: z.infer<typeof schema> = new Proxy({} as z.infer<typeof schema>, {
  get: (_t, key) => getAiEnv()[key as keyof z.infer<typeof schema>],
});

export type AiEnv = z.infer<typeof schema>;
