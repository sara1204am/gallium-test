/**
 * Worker-side AI helper for Translation Manager jobs.
 *
 * Mirrors `apps/web/src/server/services/translations/ai/ai-client.ts` because
 * Node packages cannot cross-import; the file is intentionally small. Calls go
 * through the unified OpenAI-compatible client (AI_KEY / AI_BASE_URL /
 * AI_MODEL), so any provider/model works without code changes.
 */
import { env } from '../env';
import { prisma } from '../prisma';
import { complete } from './llm';
import { hasAiKey } from './openai-client';

/** The model every translation call uses — driven by the `AI_MODEL` env var. */
export function getModel(): string {
  return env.AI_MODEL;
}

export async function getAppContext(): Promise<string> {
  const row = await prisma.translation_module_settings.findUnique({ where: { id: 'singleton' } });
  return row?.appContext ?? '';
}

export interface CallInput {
  system: string;
  user: string;
  maxTokens?: number;
}

export interface CallResult<T> {
  text: string;
  json: T | null;
  model: string;
}

export async function callAi<T = unknown>(input: CallInput): Promise<CallResult<T>> {
  if (!hasAiKey()) throw new Error('ai_not_configured');
  const text = await complete({
    system: input.system,
    user: input.user,
    maxTokens: input.maxTokens ?? 1024,
  });
  return { text, json: extractJson<T>(text), model: env.AI_MODEL };
}

export function extractJson<T = unknown>(raw: string): T | null {
  const tried: string[] = [raw.trim()];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) tried.push(fence[1].trim());
  const objStart = raw.indexOf('{');
  const objEnd = raw.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) tried.push(raw.slice(objStart, objEnd + 1));
  const arrStart = raw.indexOf('[');
  const arrEnd = raw.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) tried.push(raw.slice(arrStart, arrEnd + 1));
  for (const c of tried) {
    try { return JSON.parse(c) as T; } catch { /* try next */ }
  }
  return null;
}
