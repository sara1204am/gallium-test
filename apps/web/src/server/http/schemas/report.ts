import { z } from 'zod';

const paramDefSchema = z.object({
  name: z.string().min(1).max(50).regex(/^[a-zA-Z_]\w*$/, 'must be a valid identifier'),
  label: z.string().min(1).max(100),
  type: z.enum(['string', 'number', 'boolean']),
  required: z.boolean(),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

export const createTemplateSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(2000).optional(),
    queryKey: z.string().min(1).max(100),
    parameters: z.array(paramDefSchema).default([]),
    template: z.string().min(1).max(100_000),
  })
  .strict();
