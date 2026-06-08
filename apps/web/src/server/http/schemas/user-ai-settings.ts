import { z } from 'zod';

export const featuresEnabledSchema = z.object({
  navigation: z.boolean(),
  search: z.boolean(),
  help: z.boolean(),
  prefillBeneficiary: z.boolean(),
  prefillAlert: z.boolean(),
  voice: z.boolean(),
});

export const userAiSettingsPutSchema = z.object({
  // Empty/absent apiKey leaves the stored key unchanged (write-only). Set
  // `clearApiKey: true` to remove it.
  apiKey: z.string().max(512).optional(),
  clearApiKey: z.boolean().optional(),
  baseUrl: z
    .string()
    .max(500)
    .refine((v) => v === '' || /^https?:\/\//.test(v), 'baseUrl must be an http(s) URL')
    .optional(),
  model: z.string().max(100).optional(),
  embeddingModel: z.string().max(100).optional(),
  featuresEnabled: featuresEnabledSchema,
  feedbackOptIn: z.boolean(),
  memoryOptIn: z.boolean(),
  historyOptIn: z.boolean(),
});

export type FeaturesEnabledInput = z.infer<typeof featuresEnabledSchema>;
export type UserAiSettingsPut = z.infer<typeof userAiSettingsPutSchema>;
