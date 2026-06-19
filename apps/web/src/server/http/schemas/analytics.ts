import { z } from 'zod';

/** Query params shared across analytics endpoints. All optional. */
export const analyticsQuerySchema = z
  .object({
    /** Narrow scope to a single office (admin only; scoped users use their resolved scope). */
    officeId: z.string().max(50).optional(),
    /** Number of days / weeks window (interpretation is per-endpoint). */
    days: z.coerce.number().int().min(1).max(365).optional(),
    /** Specific indicator to filter by (UUID). */
    indicatorId: z.string().max(50).optional(),
    /** ISO month string e.g. '2026-06' for monthly-stats reports. */
    month: z
      .string()
      .regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM')
      .optional(),
    /** Scale code to scope avg-improvement to a specific scale. */
    scaleCode: z.string().max(50).optional(),
    /** Indicator code to filter measurements. */
    indicatorCode: z.string().max(50).optional(),
    /** Number of weeks for trend endpoints (default handled by service). */
    weeks: z.coerce.number().int().min(1).max(52).optional(),
    /** Result row limit for table endpoints. */
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
