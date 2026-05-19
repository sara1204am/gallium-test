// P16 — AI Agent tool-use prompt (Opus 4.7, Tier 3).
import { z } from 'zod';
export { systemPrompt } from '@ga10/shared/types/agent-prompts';

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
}

export function buildUserTurn(messages: ConversationMessage[], latestMessage: string): string {
  const history = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
  return history ? `${history}\nuser: ${latestMessage}` : latestMessage;
}

export const toolCallResultSchema = z.object({
  toolCalls: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        arguments: z.record(z.unknown()),
      }),
    )
    .optional()
    .default([]),
  content: z.string().optional().default(''),
  stopReason: z.enum(['end_turn', 'tool_use', 'max_tokens']).default('end_turn'),
});

export type ToolCallResult = z.infer<typeof toolCallResultSchema>;
