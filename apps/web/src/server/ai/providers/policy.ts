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

// Vision is much slower than text completions (a full-page document routinely
// takes 20-40s), so it gets its own timeout (default 60s) instead of the general
// AI_TIMEOUT_MS. Read directly from env to avoid widening the unified AI schema.
const VISION_TIMEOUT_MS = Number(process.env.AI_VISION_TIMEOUT_MS) || 60_000;

/** Native Anthropic (Claude) vision call — `image` content blocks + `max_tokens`,
 *  not the OpenAI `image_url` shape. This is the path that worked pre-merge; the
 *  SDK is imported lazily so the package stays optional unless Claude is the
 *  configured vision model. */
async function callAnthropicVision(req: VisionRequest): Promise<VisionResult> {
  // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK import — optional dependency
  const Sdk = (await import('@anthropic-ai/sdk')) as any;
  const Ctor = Sdk.default ?? Sdk.Anthropic;
  const client = new Ctor({ apiKey: aiEnv.AI_VISION_KEY, timeout: VISION_TIMEOUT_MS });

  // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK response shape
  const res: any = await client.messages.create({
    model: aiEnv.AI_VISION_MODEL,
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

/** OpenAI-compatible multimodal vision call (`image_url` content parts). */
async function callOpenAiVision(req: VisionRequest): Promise<VisionResult> {
  const opts: ClientOptions = { apiKey: aiEnv.AI_VISION_KEY, timeout: VISION_TIMEOUT_MS };
  if (aiEnv.AI_VISION_BASE_URL) opts.baseURL = aiEnv.AI_VISION_BASE_URL;
  const client = new OpenAI(opts);

  const res = await client.chat.completions.create({
    model: aiEnv.AI_VISION_MODEL,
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

/**
 * Vision entrypoint. Routes ONLY image recognition — the text path stays on the
 * unified client (DeepSeek). Provider is chosen by the vision model id: a
 * `claude*` model goes through the native Anthropic SDK (`image` blocks +
 * `max_tokens`), exactly as it worked before the dev merge; anything else goes
 * through the OpenAI-compatible client (`image_url`). Config comes from
 * AI_VISION_KEY / AI_VISION_BASE_URL / AI_VISION_MODEL (see ai/env.ts). The
 * resolved model MUST be multimodal — a text-only model (e.g. DeepSeek) 400s on
 * image input. Returns raw text + resolved model + token usage so the caller can
 * log to `ai_prompt_log` and validate output.
 */
export async function runVision(req: VisionRequest): Promise<VisionResult> {
  if (!aiEnv.AI_VISION_KEY) {
    throw new Error(`vision recognition failed for task '${req.task}' — AI key not configured (set AI_KEY or AI_VISION_KEY)`);
  }
  const isClaude = aiEnv.AI_VISION_MODEL.toLowerCase().startsWith('claude');
  return isClaude ? callAnthropicVision(req) : callOpenAiVision(req);
}
