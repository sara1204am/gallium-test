// Multi-model routing table. Switching an entry's `provider` to 'ollama'
// routes that task to the Ollama adapter without any other code changes.
import OpenAI, { type ClientOptions } from 'openai';
import type { LlmClient } from '../client';
import { llm } from '../client';
import { aiEnv } from '../env';
import { OllamaClient } from './ollama';

export type AgentTask = 'tool-use' | 'explain' | 'translate' | 'summarize';

// Multimodal (vision) tasks are routed separately from text-only `AgentTask`s
// because not every provider/client in the table supports image inputs.
export type VisionTask = 'recognize-template';

export type ProviderName = 'openai' | 'anthropic' | 'ollama';

export interface ProviderConfig {
  provider: ProviderName;
  model: string;
}

export const PROVIDER_POLICY: Record<AgentTask, ProviderConfig> = {
  'tool-use': { provider: 'openai', model: 'gpt-4o' },
  'explain': { provider: 'openai', model: 'gpt-4o-mini' },
  'translate': { provider: 'openai', model: 'gpt-4o-mini' },
  'summarize': { provider: 'openai', model: 'gpt-4o-mini' },
};

// Vision routing is kept in its own table: each task maps to an ORDERED chain of
// provider configs. The first entry is the primary; the rest are fallbacks tried
// in order when the primary has no API key configured or its call errors. The
// resolved model MUST be multimodal-capable. Callers never hardcode a model —
// the policy owns provider + model selection.
export const VISION_POLICY: Record<VisionTask, ProviderConfig[]> = {
  'recognize-template': [
    { provider: 'anthropic', model: 'claude-sonnet-4-6' },
    { provider: 'openai', model: 'gpt-4o' },
  ],
};

export function getClientForTask(task: AgentTask): LlmClient {
  const config = PROVIDER_POLICY[task];
  if (config.provider === 'ollama') {
    const baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
    return new OllamaClient(baseUrl, config.model);
  }

  // Delegate to the existing singleton client (openai / anthropic).
  // The singleton reads AI_PROVIDER from env; the model override is not
  // applied to the singleton — for per-task model control, configure
  // AI_MODEL per provider or switch to 'ollama' in PROVIDER_POLICY.
  return llm();
}

// ─── Vision (multimodal) entrypoint ──────────────────────────────────────────

export interface VisionRequest {
  task: VisionTask;
  system: string;
  /** User text prompt accompanying the image. */
  user: string;
  /** Raw base64 (no data: prefix) of the image. */
  imageBase64: string;
  /** Image MIME type — MUST be a real image type (png/jpeg/webp/gif). */
  imageMimeType: string;
  maxTokens?: number;
}

export interface VisionResult {
  text: string;
  model: string;
  usage?: { inputTokens: number; outputTokens: number };
}

/** Whether a provider has the API key it needs for a vision call. */
function hasVisionKey(provider: ProviderName): boolean {
  if (provider === 'openai') return Boolean(aiEnv.OPENAI_API_KEY);
  if (provider === 'anthropic') return Boolean(aiEnv.ANTHROPIC_API_KEY);
  return false; // ollama vision is not wired
}

/** OpenAI multimodal (gpt-4o family) vision call. */
async function callOpenAiVision(model: string, req: VisionRequest): Promise<VisionResult> {
  const apiKey = aiEnv.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');
  const opts: ClientOptions = { apiKey, timeout: aiEnv.AI_VISION_TIMEOUT_MS };
  if (aiEnv.OPENAI_BASE_URL) opts.baseURL = aiEnv.OPENAI_BASE_URL;
  const client = new OpenAI(opts);

  const res = await client.chat.completions.create({
    model,
    max_completion_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
    messages: [
      { role: 'system', content: req.system },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:${req.imageMimeType};base64,${req.imageBase64}`, detail: 'high' },
          },
          { type: 'text', text: req.user },
        ],
      },
    ],
  });

  const text = res.choices[0]?.message?.content ?? '';
  return {
    text,
    model: res.model,
    usage: res.usage
      ? { inputTokens: res.usage.prompt_tokens, outputTokens: res.usage.completion_tokens }
      : undefined,
  };
}

/** Anthropic multimodal (Claude) vision call. The SDK is imported lazily so the
 *  package stays optional until anthropic is actually configured. */
async function callAnthropicVision(model: string, req: VisionRequest): Promise<VisionResult> {
  const apiKey = aiEnv.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured');
  // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK import — optional dependency
  const Sdk = (await import('@anthropic-ai/sdk')) as any;
  const Ctor = Sdk.default ?? Sdk.Anthropic;
  const client = new Ctor({ apiKey, timeout: aiEnv.AI_VISION_TIMEOUT_MS });

  // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK response shape
  const res: any = await client.messages.create({
    model,
    max_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
    system: req.system,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: req.imageMimeType, data: req.imageBase64 } },
          { type: 'text', text: req.user },
        ],
      },
    ],
  });

  const block = res.content?.[0];
  const text: string = block?.type === 'text' ? (block.text as string) : '';
  return {
    text,
    model: res.model as string,
    usage: { inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 },
  };
}

function callVision(config: ProviderConfig, req: VisionRequest): Promise<VisionResult> {
  switch (config.provider) {
    case 'openai':
      return callOpenAiVision(config.model, req);
    case 'anthropic':
      return callAnthropicVision(config.model, req);
    case 'ollama':
      throw new Error("vision provider 'ollama' not yet supported");
  }
}

/**
 * Provider-policy vision entrypoint. Walks the {@link VISION_POLICY} chain for
 * the task (callers never hardcode a model): tries the primary provider, then
 * falls back to the next on a missing key or a failed call. Returns the raw
 * text + resolved model + token usage so the caller can log to `ai_prompt_log`
 * and validate the output. Throws an aggregate error only if every provider in
 * the chain fails.
 */
export async function runVision(req: VisionRequest): Promise<VisionResult> {
  const chain = VISION_POLICY[req.task];
  const failures: string[] = [];

  for (const config of chain) {
    if (!hasVisionKey(config.provider)) {
      failures.push(`${config.provider}: no API key configured`);
      continue;
    }
    try {
      return await callVision(config, req);
    } catch (err) {
      failures.push(`${config.provider}/${config.model}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  throw new Error(`vision recognition failed for task '${req.task}' — ${failures.join(' | ')}`);
}
