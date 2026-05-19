import { z } from 'zod';

export const agentChatSchema = z.object({
  message: z.string().min(1).max(4000),
  conversationId: z.string().uuid().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export type AgentChatInput = z.infer<typeof agentChatSchema>;

export const agentConfirmSchema = z.object({
  jobId: z.string().min(1),
  confirmed: z.boolean(),
});

export type AgentConfirmInput = z.infer<typeof agentConfirmSchema>;
