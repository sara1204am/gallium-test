import { z } from 'zod';

export const aiSettingToggleSchema = z.object({
  capKey: z.string().min(1).max(64),
  enabled: z.boolean(),
  officeId: z.string().max(50).nullable().optional(),
});
