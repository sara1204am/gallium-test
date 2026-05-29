/**
 * Translation Manager — unified AI client + helpers.
 *
 * Server-only. NEVER import from a `'use client'` file. Every AI call in the
 * module flows through the app-wide provider-agnostic client (`@/server/ai`),
 * which speaks the OpenAI-compatible API against `AI_BASE_URL` with `AI_KEY`
 * and `AI_MODEL` (see `src/server/ai/env.ts`). The key is never returned in any
 * HTTP response.
 *
 * The model is resolved from `AI_MODEL` so a deployment can point the whole app
 * at any provider/model (OpenAI, deepseek, a local server, …) with no code
 * change. All translation prompts ask for JSON output; `callAi` parses that
 * JSON via `extractJson` or returns `null`.
 */
import 'server-only';
import type { PrismaClient } from '@prisma/client';
import { llm, hasProviderKey } from '@/server/ai/client';
import { aiEnv } from '@/server/ai/env';

/** Convenience used by the 503 path in every AI route handler. */
export function isAiConfigured(): boolean {
  return hasProviderKey();
}

/** The model every translation call uses — driven by the `AI_MODEL` env var. */
export function getModel(): string {
  return aiEnv.AI_MODEL;
}

/** Read appContext from settings (used by every prompt for project context). */
export async function getAppContext(prisma: PrismaClient): Promise<string> {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });
  return settings?.appContext ?? '';
}

export interface CallAiInput {
  prisma: PrismaClient;
  system: string;
  user: string;
  /** Accepted for backward compatibility; the unified client ignores it. */
  temperature?: number;
  /** Max output tokens. Defaults to 1024. */
  maxTokens?: number;
}

export interface CallAiResult<T = unknown> {
  /** Raw model text. */
  text: string;
  /** Parsed JSON body if the model returned a JSON object/array. */
  json: T | null;
  /** Model that produced the answer (mirrors `getModel`). */
  model: string;
}

/**
 * Single helper for every prompt. Calls the unified LLM client and tries to
 * extract a JSON object from the model's text reply.
 *
 * The system prompt is responsible for instructing the model to return JSON.
 * We try a few extraction strategies because models sometimes wrap JSON in
 * ```json fenced blocks``` or leading prose.
 */
export async function callAi<T = unknown>(
  input: CallAiInput,
): Promise<CallAiResult<T>> {
  if (!hasProviderKey()) {
    throw new Error('ai_not_configured');
  }
  const res = await llm().complete({
    system: input.system,
    user: input.user,
    maxTokens: input.maxTokens ?? 1024,
  });
  const json = extractJson<T>(res.text);
  return { text: res.text, json, model: res.model };
}

/**
 * Extract a JSON object/array from arbitrary model output:
 *  1. Try the full string.
 *  2. Strip ```json fences``` and try again.
 *  3. Grab the substring between the first `{` and the last `}` (or `[`/`]`).
 */
export function extractJson<T = unknown>(raw: string): T | null {
  const tried: string[] = [raw.trim()];
  // Strip fenced blocks: ```json ... ``` or ``` ... ```
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) tried.push(fence[1].trim());
  // Find first `{` and last `}` — handles leading prose like "Sure! Here's the JSON: {...}".
  const objStart = raw.indexOf('{');
  const objEnd = raw.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) {
    tried.push(raw.slice(objStart, objEnd + 1));
  }
  const arrStart = raw.indexOf('[');
  const arrEnd = raw.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) {
    tried.push(raw.slice(arrStart, arrEnd + 1));
  }
  for (const candidate of tried) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}
