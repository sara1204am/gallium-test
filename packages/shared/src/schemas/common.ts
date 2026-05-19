import { z } from 'zod';

const OBJECT_FIELD_MAX_BYTES = 32_768;

export const objectFieldSchema = z
  .record(z.string(), z.unknown())
  .refine(
    (v) => JSON.stringify(v).length <= OBJECT_FIELD_MAX_BYTES,
    { message: 'Object data too large (max 32 KB).' },
  )
  .optional();

export type ObjectField = z.infer<typeof objectFieldSchema>;
