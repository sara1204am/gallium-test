import type { LlmClient, LlmCompletionRequest, LlmCompletionResult } from '../client';

interface OllamaRequest {
  model: string;
  prompt: string;
  system?: string;
  stream: false;
  options?: { num_predict?: number };
}

interface OllamaResponse {
  model: string;
  response: string;
  done: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
}

export class OllamaClient implements LlmClient {
  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
  ) {}

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const body: OllamaRequest = {
      model: this.model,
      prompt: req.user,
      system: req.system,
      stream: false,
      options: req.maxTokens ? { num_predict: req.maxTokens } : undefined,
    };

    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Ollama request failed: ${res.status} ${res.statusText}`);
    }

    const data = (await res.json()) as OllamaResponse;

    return {
      text: data.response,
      model: data.model,
      usage: {
        inputTokens: data.prompt_eval_count ?? 0,
        outputTokens: data.eval_count ?? 0,
      },
    };
  }

  async *stream(req: LlmCompletionRequest): AsyncIterable<string> {
    // Streaming not implemented for Ollama, yield full response
    const res = await this.complete(req);
    yield res.text;
  }
}
