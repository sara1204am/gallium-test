import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { generateReport } from '@/server/services/report-generate.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  templateId: z.string().min(1),
  params:     z.record(z.unknown()).default({}),
  output:     z.enum(['pdf', 'docx', 'preview']).default('pdf'),
  engine:     z.enum(['auto', 'frontend', 'backend']).default('auto'),
  // Local (client-facing) generation: render with the frontend engine but DON'T
  // persist to storage — record an `isLocal` history row (no filePath) and return
  // the bytes inline (brief §16.2, finding P1-7). Ignored for signed reports,
  // which must go through the backend signer.
  local:      z.boolean().default(false),
  // Owner-only: render the live DRAFT instead of the published snapshot, to test
  // unpublished edits before publishing. Ignored for non-owners (they always get
  // the published version snapshot).
  draft:      z.boolean().default(false),
}).strict();

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'report-generate', points: 60, duration: 3600 }, claims.sub);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw new ValidationError({ code: 'invalid_body' });
  }

  const result = await generateReport(claims, body);
  if (!result.ok) return httpError(result.status, result.code, result.message);
  return json(result.payload, result.status);
}, { csrf: true });
