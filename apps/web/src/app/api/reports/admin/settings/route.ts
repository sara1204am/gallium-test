import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { requireReportSettingsAdmin } from '@/server/services/report-acl.service';
import { getReportSettings } from '@/server/reports/settings/get-settings';
import { updateReportSettings } from '@/server/reports/settings/update-settings';
import { COUNTRY_CODES } from '@/lib/constants/countries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Reports-module settings card. GET returns the current (effective) settings;
// PUT applies a validated patch. Both gated by `report:settings` admin.
const putSchema = z
  .object({
    pkiOrgName: z.string().trim().min(3).max(50),
    pkiCountry: z
      .string()
      .trim()
      .length(2)
      .transform((v) => v.toUpperCase())
      .refine((v) => COUNTRY_CODES.has(v), 'invalid_country'),
    signerNameMode: z.enum(['locked', 'open']),
    defaultSignReason: z.string().trim().max(50).nullable(),
    cacheTtlSeconds: z.number().int().min(0).max(604_800),
    jobTimeoutMs: z.number().int().min(1_000).max(600_000),
    maxJobRetries: z.number().int().min(0).max(10),
    retentionDays: z.number().int().min(0).max(3_650),
  })
  .strict();

export const GET = withAuth(async ({ claims }) => {
  await requireReportSettingsAdmin({ userId: claims.sub, roles: claims.roles });
  const settings = await getReportSettings();
  return json(settings);
});

export const PUT = withAuth(async ({ req, claims }) => {
  await requireReportSettingsAdmin({ userId: claims.sub, roles: claims.roles });

  let body: z.infer<typeof putSchema>;
  try {
    body = putSchema.parse(await req.json());
  } catch {
    return httpError(400, 'invalid_body');
  }

  // Empty reason → store null (means "use the built-in fallback").
  const patch = { ...body, defaultSignReason: body.defaultSignReason?.trim() || null };
  const settings = await updateReportSettings(patch, claims.sub);
  return json(settings);
}, { csrf: true });
