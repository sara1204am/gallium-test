/**
 * Unified AI JSON call helper for the Translation Manager.
 *
 * Wraps the low-level `callAi()` (which talks to the provider-agnostic LLM
 * client and best-effort extracts JSON from the model text) with strict Zod
 * validation of the parsed output. Every sync capability that asks the model
 * for a JSON object should flow through here so parse + validation behaviour is
 * identical across the surface.
 *
 * Server-only. NEVER import from a `'use client'` file.
 */
import 'server-only';
import type { PrismaClient } from '@prisma/client';
import type { ZodSchema } from 'zod';
import { BadRequestError } from '@/server/http/errors';
import { callAi } from './ai-client';

export interface CallAiJsonInput {
  prisma: PrismaClient;
  /**
   * A label for the prompt being run (e.g. `'translate'`, `'validate'`). Used
   * only for error context — the actual prompt content is `system` + `user`.
   */
  promptName: string;
  system: string;
  user: string;
  /** Accepted for backward compatibility; the unified client ignores it. */
  temperature?: number;
  /** Max output tokens. Defaults to 1024 (the `callAi` default). */
  maxTokens?: number;
}

export interface CallAiJsonResult<T> {
  /** The Zod-validated, parsed model output. */
  data: T;
  /** Raw model text. */
  text: string;
  /** Model that produced the answer. */
  model: string;
}

/**
 * Run an AI prompt expecting a JSON object back, then validate it against
 * `schema`. Throws `BadRequestError('ai_parse_failed')` when the model returns
 * no JSON or the JSON fails validation — matching the existing per-service
 * behaviour (which threw the same code on a null parse).
 */
export async function callAiJson<T>(
  input: CallAiJsonInput,
  schema: ZodSchema<T>,
): Promise<CallAiJsonResult<T>> {
  const res = await callAi<unknown>({
    prisma: input.prisma,
    system: input.system,
    user: input.user,
    temperature: input.temperature,
    maxTokens: input.maxTokens,
  });
  if (res.json === null) {
    throw new BadRequestError('ai_parse_failed', {
      prompt: input.promptName,
      raw: res.text.slice(0, 200),
    });
  }
  const parsed = schema.safeParse(res.json);
  if (!parsed.success) {
    throw new BadRequestError('ai_parse_failed', {
      prompt: input.promptName,
      issues: parsed.error.flatten(),
    });
  }
  return { data: parsed.data, text: res.text, model: res.model };
}
