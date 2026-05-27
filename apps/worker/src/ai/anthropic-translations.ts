/**
 * Worker-side Anthropic helper for Translation Manager jobs (Phase 3).
 *
 * Mirrors `apps/web/src/server/services/translations/ai/anthropic-client.ts`
 * because Node packages cannot cross-import; the file is intentionally small.
 */
import Anthropic from '@anthropic-ai/sdk';
import { env } from '../env';
import { prisma } from '../prisma';

let _client: Anthropic | null = null;

function getApiKey(): string | undefined {
  // Prefer the canonical AI_KEY (also covers OPENAI fallback for non-Claude
  // models). Fall back to ANTHROPIC_API_KEY when set explicitly.
  return env.AI_KEY ?? env.ANTHROPIC_API_KEY;
}

export function getAnthropic(): Anthropic | null {
  const key = getApiKey();
  if (!key) return null;
  if (!_client) {
    _client = new Anthropic({ apiKey: key, timeout: 60_000 });
  }
  return _client;
}

export async function getModel(): Promise<string> {
  const row = await prisma.translation_module_settings.findUnique({ where: { id: 'singleton' } });
  return row?.aiModel ?? 'claude-sonnet-4-20250514';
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

export async function callAnthropic<T = unknown>(input: CallInput): Promise<CallResult<T>> {
  const client = getAnthropic();
  if (!client) throw new Error('anthropic_not_configured');
  const model = await getModel();
  const message = await client.messages.create({
    model,
    max_tokens: input.maxTokens ?? 1024,
    system: input.system,
    messages: [{ role: 'user', content: input.user }],
  });
  let text = '';
  for (const block of message.content) {
    if (block.type === 'text' && typeof block.text === 'string') text += block.text;
  }
  return { text, json: extractJson<T>(text), model };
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
