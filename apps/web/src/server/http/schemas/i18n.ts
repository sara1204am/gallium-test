import { z } from 'zod';

export const translationUpsertSchema = z
  .object({
    module: z.string().min(1).max(100),
    key: z.string().min(1).max(255),
    lang: z.string().min(2).max(5),
    value: z.string().max(10000),
  })
  .strict();

export const translationUpdateSchema = z
  .object({
    value: z.string().max(10000),
  })
  .strict();
