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

// Vision routing is kept in its own table: the resolved model MUST be a
// multimodal-capable one. Callers never hardcode a model — the policy owns it.
export const VISION_POLICY: Record<VisionTask, ProviderConfig> = {
  'recognize-template': { provider: 'openai', model: 'gpt-4o' },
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

/**
 * Provider-policy vision entrypoint. Resolves the provider + multimodal model
 * from {@link VISION_POLICY} (callers never hardcode a model) and sends the
 * image to the resolved provider. Returns the raw text + resolved model +
 * token usage so the caller can log to `ai_prompt_log` and validate output.
 *
 * Only OpenAI multimodal is wired today; flipping a VISION_POLICY entry to a
 * future Anthropic/Ollama vision adapter is a one-line change here.
 */
export async function runVision(req: VisionRequest): Promise<VisionResult> {
  const config = VISION_POLICY[req.task];

  if (config.provider !== 'openai') {
    throw new Error(`vision provider '${config.provider}' not yet supported`);
  }
  if (!aiEnv.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not configured');

  const opts: ClientOptions = { apiKey: aiEnv.OPENAI_API_KEY, timeout: aiEnv.AI_TIMEOUT_MS };
  if (aiEnv.OPENAI_BASE_URL) opts.baseURL = aiEnv.OPENAI_BASE_URL;
  const client = new OpenAI(opts);

  const res = await client.chat.completions.create({
    model: config.model,
    max_completion_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
    messages: [
      { role: 'system', content: req.system },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: `data:${req.imageMimeType};base64,${req.imageBase64}`,
              detail: 'high',
            },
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
