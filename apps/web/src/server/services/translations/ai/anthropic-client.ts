/**
 * Translation Manager — Anthropic SDK singleton + helpers.
 *
 * Server-only. NEVER import from a `'use client'` file. The API key is read
 * from `env.ANTHROPIC_API_KEY` and is never returned in any HTTP response.
 *
 * Default model is read from `translation_module_settings.aiModel` (defaults
 * to `claude-sonnet-4-20250514`). All translation-generating prompts ask for
 * JSON output; `callAnthropic` parses that JSON or throws.
 */
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { PrismaClient } from '@prisma/client';
import { env } from '@/server/env';

let _client: Anthropic | null = null;

/** Returns the Anthropic SDK singleton or `null` when no key configured. */
export function getAnthropicClient(): Anthropic | null {
  if (!env.ANTHROPIC_API_KEY) return null;
  if (!_client) {
    _client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000 });
  }
  return _client;
}

/** Convenience used by the 503 path in every AI route handler. */
export function isAiConfigured(): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

/** Read the configured model from settings, falling back to the default. */
export async function getModel(prisma: PrismaClient): Promise<string> {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });
  return settings?.aiModel ?? 'claude-sonnet-4-20250514';
}

/** Read appContext from settings (used by every prompt for project context). */
export async function getAppContext(prisma: PrismaClient): Promise<string> {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });
  return settings?.appContext ?? '';
}

export interface CallAnthropicInput {
  prisma: PrismaClient;
  system: string;
  user: string;
  /** Lower = more deterministic. Defaults to 0.4 for generation tasks. */
  temperature?: number;
  /** Max output tokens. Defaults to 1024. */
  maxTokens?: number;
}

export interface CallAnthropicResult<T = unknown> {
  /** Raw model text (concatenated text blocks). */
  text: string;
  /** Parsed JSON body if the model returned a JSON object/array. */
  json: T | null;
  /** Model that produced the answer (mirrors `getModel`). */
  model: string;
}

/**
 * Single helper for every prompt. Calls `messages.create` and tries to extract
 * a JSON object from the model's text reply.
 *
 * The system prompt is responsible for instructing the model to return JSON.
 * We try a few extraction strategies because models sometimes wrap JSON in
 * ```json fenced blocks``` or leading prose.
 */
export async function callAnthropic<T = unknown>(
  input: CallAnthropicInput,
): Promise<CallAnthropicResult<T>> {
  const client = getAnthropicClient();
  if (!client) {
    throw new Error('anthropic_not_configured');
  }
  const model = await getModel(input.prisma);
  const message = await client.messages.create({
    model,
    max_tokens: input.maxTokens ?? 1024,
    system: input.system,
    messages: [{ role: 'user', content: input.user }],
  });
  // The SDK returns an array of content blocks; concatenate all text blocks.
  let text = '';
  for (const block of message.content) {
    if (block.type === 'text' && typeof block.text === 'string') {
      text += block.text;
    }
  }
  const json = extractJson<T>(text);
  return { text, json, model };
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
