// Provider-agnostic LLM client. Every AI call in the app flows through this
// one client, which speaks the OpenAI-compatible API against `AI_BASE_URL`
// with `AI_KEY` + `AI_MODEL`. That single contract covers OpenAI and every
// gateway/self-host that exposes an OpenAI-compatible endpoint — so swapping
// models/providers is just three env vars (see ai/env.ts), no code change.
import OpenAI, { type ClientOptions } from 'openai';
import { aiEnv } from './env';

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

class OpenAiCompatibleClient implements AgentLlmClient {
  private client: OpenAI;
  constructor(apiKey: string, private model: string) {
    const opts: ClientOptions = { apiKey, timeout: aiEnv.AI_TIMEOUT_MS };
    if (aiEnv.AI_BASE_URL) opts.baseURL = aiEnv.AI_BASE_URL;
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

function requireKey(): string {
  if (!aiEnv.AI_KEY) throw new Error('AI key not configured (set AI_KEY)');
  return aiEnv.AI_KEY;
}

/**
 * Whether an AI key is configured. The `provider` argument is accepted for
 * backward compatibility but ignored — there is one unified key now.
 */
export function hasProviderKey(_provider?: 'openai' | 'anthropic'): boolean {
  return Boolean(aiEnv.AI_KEY);
}

/**
 * Create an LLM client. `provider` is accepted for backward compatibility but
 * ignored — every call uses the unified OpenAI-compatible client. `model`
 * defaults to `AI_MODEL` when omitted.
 */
export function createProviderClient(
  _provider?: 'openai' | 'anthropic',
  model?: string,
): LlmClient {
  return new OpenAiCompatibleClient(requireKey(), model || aiEnv.AI_MODEL);
}

let cachedLlm: LlmClient | null = null;
let cachedAgent: AgentLlmClient | null = null;

export function llm(): LlmClient {
  if (!cachedLlm) cachedLlm = new OpenAiCompatibleClient(requireKey(), aiEnv.AI_MODEL);
  return cachedLlm;
}

export function agentLlm(): AgentLlmClient {
  if (!cachedAgent) cachedAgent = new OpenAiCompatibleClient(requireKey(), aiEnv.AI_MODEL);
  return cachedAgent;
}
