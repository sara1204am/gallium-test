import { z } from 'zod';

export const clarifyInputSchema = z
  .object({
    description: z.string().min(3).max(2000),
    language: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/, 'expected BCP-47 tag')
      .optional(),
  })
  .strict();

export type ClarifyInput = z.infer<typeof clarifyInputSchema>;

// Loose schema for the rolling 50-event buffer from `event-buffer.store` —
// validated as a generic JSON array so a schema bump in the Task 1 store does
// not break submissions. Per Task 3 spec, the field is best-effort.
export const recentActionsSchema = z
  .array(z.record(z.string(), z.unknown()))
  .max(50)
  .optional()
  .default([]);

// GA10 Bug Reporter AI — Task 2: console-error capture. The client trims
// messages to 500 chars and the stack to the first 3 lines (~2k chars).
// Mirrors `ConsoleErrorEntry` from `event-buffer.store`.
export const consoleErrorEntrySchema = z
  .object({
    type: z.enum(['js-error', 'unhandled-promise', 'console-error']),
    message: z.string().max(2000),
    stack: z.string().max(4000).default(''),
    timestamp: z.number().int().nonnegative(),
  })
  .strict();

export const consoleErrorsSchema = z
  .array(consoleErrorEntrySchema)
  .max(20)
  .optional()
  .default([]);

export const submitMetaSchema = z.object({
  description: z.string().min(3).max(2000),
  severity: z.enum(['low', 'medium', 'high']),
  pageUrl: z.string().max(2000).optional().default(''),
  userAgent: z.string().max(500).optional().default(''),
  qaAnswers: z
    .array(
      z.object({
        question: z.string().min(1).max(300),
        answer: z.string().max(2000),
      }),
    )
    .min(0)
    .max(10),
  recentActions: recentActionsSchema,
  consoleErrors: consoleErrorsSchema,
});

export type SubmitMeta = z.infer<typeof submitMetaSchema>;
