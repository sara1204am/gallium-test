import { z } from 'zod';
import { FAKER_RULE_REGEX } from '@ga10/shared/types/anonymizer';

// Faker dot-path: "person.fullName", "date.past", "random.uuid" — 1-3 segments.
const ruleSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(FAKER_RULE_REGEX, 'invalid_faker_rule');

const iconSchema = z.string().min(1).max(50).optional();

export const anonymizerPresetCreateSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  rule: ruleSchema,
  icon: iconSchema,
});

export const anonymizerPresetUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  rule: ruleSchema.optional(),
  icon: iconSchema.nullable().optional(),
});

export const anonymizerPresetPreviewSchema = z.object({
  rule: ruleSchema,
});

export type AnonymizerPresetCreateInput = z.infer<typeof anonymizerPresetCreateSchema>;
export type AnonymizerPresetUpdateInput = z.infer<typeof anonymizerPresetUpdateSchema>;
