// Shared OpenAI-compatible client builder for the worker. Mirrors the unified
// AI config used by apps/web (AI_KEY / AI_BASE_URL / AI_MODEL). Any
// OpenAI-compatible endpoint works; jobs that need a raw client (Whisper
// transcription, vision) call buildAiClient().
import OpenAI, { type ClientOptions } from 'openai';
import { env } from '../env';

export function hasAiKey(): boolean {
  return Boolean(env.AI_KEY);
}

export function buildAiClient(opts: Partial<ClientOptions> = {}): OpenAI {
  if (!env.AI_KEY) throw new Error('AI key not configured (set AI_KEY)');
  const o: ClientOptions = { apiKey: env.AI_KEY, ...opts };
  if (env.AI_BASE_URL) o.baseURL = env.AI_BASE_URL;
  return new OpenAI(o);
}
