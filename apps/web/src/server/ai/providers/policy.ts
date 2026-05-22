// Multi-model routing table. Switching an entry's `provider` to 'ollama'
// routes that task to the Ollama adapter without any other code changes.
import type { LlmClient } from '../client';
import { llm } from '../client';
import { OllamaClient } from './ollama';

export type AgentTask = 'tool-use' | 'explain' | 'translate' | 'summarize';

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
