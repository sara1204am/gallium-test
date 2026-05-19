// Minimal LLM completion client for the worker. Mirrors apps/web/src/server/ai/client.ts
// but without the provider-switching complexity — the worker only needs summarisation
// and auto-tagging which are OpenAI-only today.
import OpenAI from 'openai';
import { env } from '../env';

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY required for LLM completions');
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return client;
}

export async function complete(params: {
  system: string;
  user: string;
  json?: boolean;
  maxTokens?: number;
}): Promise<string> {
  const res = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: params.system },
      { role: 'user', content: params.user },
    ],
    max_completion_tokens: params.maxTokens ?? 512,
    ...(params.json ? { response_format: { type: 'json_object' as const } } : {}),
  });
  return res.choices[0]?.message?.content ?? '';
}
