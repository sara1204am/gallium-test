// Minimal LLM completion client for the worker. Uses the unified AI config
// (AI_KEY/AI_BASE_URL/AI_MODEL) via the OpenAI-compatible SDK — any provider/
// model works without code changes.
import type OpenAI from 'openai';
import { env } from '../env';
import { buildAiClient } from './openai-client';

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) client = buildAiClient();
  return client;
}

export async function complete(params: {
  system: string;
  user: string;
  json?: boolean;
  maxTokens?: number;
}): Promise<string> {
  const res = await getClient().chat.completions.create({
    model: env.AI_MODEL,
    messages: [
      { role: 'system', content: params.system },
      { role: 'user', content: params.user },
    ],
    max_completion_tokens: params.maxTokens ?? 512,
    ...(params.json ? { response_format: { type: 'json_object' as const } } : {}),
  });
  return res.choices[0]?.message?.content ?? '';
}
