// Provider-agnostic LLM client. Service callers talk to LlmClient and never
// to a vendor SDK directly, so flipping AI_PROVIDER is a one-line change.
import OpenAI, { type ClientOptions } from 'openai';
import { aiEnv } from './env';

// Anthropic SDK is loaded lazily so the package is optional until
// AI_PROVIDER=anthropic is actually configured (pnpm add @anthropic-ai/sdk).
// biome-ignore lint/suspicious/noExplicitAny: dynamic import before SDK is installed
type AnthropicSdk = any;

export interface LlmCompletionRequest {
  system: string;
  user: string;
  json?: boolean;
  maxTokens?: number;
}

export interface LlmCompletionResult {
  text: string;
  model: string;
  usage?: { inputTokens: number; outputTokens: number };
}

// ─── Agent (tool-use) interfaces ─────────────────────────────────────────────

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmAgentMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolCalls?: LlmToolCall[];
}

export interface LlmAgentRequest {
  system: string;
  messages: LlmAgentMessage[];
  tools: LlmToolDefinition[];
  maxTokens?: number;
}

export interface LlmAgentResponse {
  content: string | null;
  toolCalls: LlmToolCall[];
  model: string;
  usage?: { inputTokens: number; outputTokens: number };
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens';
}

export interface LlmClient {
  complete(req: LlmCompletionRequest): Promise<LlmCompletionResult>;
  stream(req: LlmCompletionRequest): AsyncIterable<string>;
}

export interface AgentLlmClient extends LlmClient {
  agentComplete(req: LlmAgentRequest): Promise<LlmAgentResponse>;
}

class OpenAiClient implements AgentLlmClient {
  private client: OpenAI;
  constructor(apiKey: string, private model: string) {
    const opts: ClientOptions = { apiKey, timeout: aiEnv.AI_TIMEOUT_MS };
    if (aiEnv.OPENAI_BASE_URL) opts.baseURL = aiEnv.OPENAI_BASE_URL;
    this.client = new OpenAI(opts);
  }

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      max_completion_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
      ...(req.json ? { response_format: { type: 'json_object' as const } } : {}),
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

  async *stream(req: LlmCompletionRequest): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      max_completion_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) yield content;
    }
  }

  async agentComplete(req: LlmAgentRequest): Promise<LlmAgentResponse> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: req.system },
      ...req.messages.map((m): OpenAI.Chat.ChatCompletionMessageParam => {
        if (m.role === 'tool') {
          return { role: 'tool', content: m.content, tool_call_id: m.toolCallId ?? '' };
        }
        if (m.role === 'assistant' && m.toolCalls?.length) {
          return {
            role: 'assistant',
            content: m.content || null,
            tool_calls: m.toolCalls.map((tc) => ({
              id: tc.id,
              type: 'function' as const,
              function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
            })),
          };
        }
        return { role: m.role as 'user' | 'assistant', content: m.content };
      }),
    ];

    const tools: OpenAI.Chat.ChatCompletionTool[] = req.tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));

    const res = await this.client.chat.completions.create({
      model: this.model,
      messages,
      tools,
      tool_choice: 'auto',
      max_completion_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
    });

    const choice = res.choices[0];
    const toolCalls: LlmToolCall[] =
      choice?.message.tool_calls?.map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: (() => {
          try {
            return JSON.parse(tc.function.arguments) as Record<string, unknown>;
          } catch {
            return {};
          }
        })(),
      })) ?? [];

    const stopReason =
      choice?.finish_reason === 'tool_calls'
        ? 'tool_use'
        : choice?.finish_reason === 'length'
          ? 'max_tokens'
          : 'end_turn';

    return {
      content: choice?.message.content ?? null,
      toolCalls,
      model: res.model,
      usage: res.usage
        ? { inputTokens: res.usage.prompt_tokens, outputTokens: res.usage.completion_tokens }
        : undefined,
      stopReason,
    };
  }
}

class AnthropicClient implements LlmClient {
  private client: AnthropicSdk | null = null;
  constructor(private readonly apiKey: string, private readonly model: string) {}

  private async getClient(): Promise<AnthropicSdk> {
    if (this.client) return this.client;
    // biome-ignore lint/suspicious/noExplicitAny: dynamic import — SDK is optional; loaded only when AI_PROVIDER=anthropic
    const Sdk = (await import('@anthropic-ai/sdk')) as any;
    const Ctor = Sdk.default ?? Sdk.Anthropic;
    this.client = new Ctor({ apiKey: this.apiKey, timeout: aiEnv.AI_TIMEOUT_MS });
    return this.client;
  }

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!this.apiKey) throw new Error('ANTHROPIC_API_KEY is not configured');
    const client = await this.getClient();
    const systemSuffix = req.json ? '\n\nRespond only with valid JSON. No prose, no fences.' : '';
    // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK response
    const res: any = await client.messages.create({
      model: this.model,
      system: req.system + systemSuffix,
      messages: [{ role: 'user', content: req.user }],
      max_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
    });
    const block = res.content?.[0];
    const text: string = block?.type === 'text' ? (block.text as string) : '';
    return {
      text,
      model: res.model as string,
      usage: { inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 },
    };
  }

  async *stream(req: LlmCompletionRequest): AsyncIterable<string> {
    const client = await this.getClient();
    // biome-ignore lint/suspicious/noExplicitAny: dynamic Anthropic SDK response
    const stream: any = await client.messages.create({
      model: this.model,
      system: req.system,
      messages: [{ role: 'user', content: req.user }],
      max_tokens: req.maxTokens ?? aiEnv.AI_MAX_OUTPUT_TOKENS,
      stream: true,
    });
    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta.text) {
        yield chunk.delta.text;
      }
    }
  }
}

/**
 * Check whether a given provider's API key is available in the environment.
 * Does NOT throw — useful for callers that want to probe before creating.
 */
export function hasProviderKey(provider: 'openai' | 'anthropic'): boolean {
  return provider === 'openai' ? Boolean(aiEnv.OPENAI_API_KEY) : Boolean(aiEnv.ANTHROPIC_API_KEY);
}

/**
 * Create a non-cached LLM client for a specific provider.
 * Throws if the provider's API key is not configured.
 *
 * Unlike the singleton `llm()` (which is pinned to AI_PROVIDER at startup),
 * this factory lets callers instantiate a client for any provider at runtime —
 * useful for routes that want a primary + fallback provider strategy.
 */
export function createProviderClient(provider: 'openai' | 'anthropic', model: string): LlmClient {
  switch (provider) {
    case 'openai': {
      if (!aiEnv.OPENAI_API_KEY) throw new Error('OpenAI API key not configured');
      return new OpenAiClient(aiEnv.OPENAI_API_KEY, model);
    }
    case 'anthropic': {
      if (!aiEnv.ANTHROPIC_API_KEY) throw new Error('Anthropic API key not configured');
      return new AnthropicClient(aiEnv.ANTHROPIC_API_KEY, model);
    }
  }
}

let cachedLlm: LlmClient | null = null;
let cachedAgent: AgentLlmClient | null = null;

export function llm(): LlmClient {
  if (cachedLlm) return cachedLlm;
  switch (aiEnv.AI_PROVIDER) {
    case 'openai':
      // biome-ignore lint/style/noNonNullAssertion: OPENAI_API_KEY is required when AI_PROVIDER=openai, validated at startup
      cachedLlm = new OpenAiClient(aiEnv.OPENAI_API_KEY!, aiEnv.AI_MODEL);
      return cachedLlm;
    case 'anthropic':
      // biome-ignore lint/style/noNonNullAssertion: ANTHROPIC_API_KEY is required when AI_PROVIDER=anthropic, validated at startup
      cachedLlm = new AnthropicClient(aiEnv.ANTHROPIC_API_KEY!, aiEnv.AI_MODEL);
      return cachedLlm;
  }
}

export function agentLlm(): AgentLlmClient {
  if (cachedAgent) return cachedAgent;
  if (aiEnv.AI_PROVIDER !== 'openai') {
    throw new Error('agentLlm() requires AI_PROVIDER=openai (OpenAI function-calling)');
  }
  // biome-ignore lint/style/noNonNullAssertion: validated at startup
  cachedAgent = new OpenAiClient(aiEnv.OPENAI_API_KEY!, aiEnv.AI_MODEL);
  return cachedAgent;
}
