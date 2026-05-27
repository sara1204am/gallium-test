/**
 * POST /api/translations/import/confirm
 *
 * Persists the parsed import payload as DRAFT values. Body shape matches
 * `ImportConfirmBody`: a list of `{ lang, json }` plus an `apply` flag map.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { ImportService } from '@/server/services/translations/import.service';
import { ImportConfirmBody } from '@/server/http/schemas/translations';
import type { NestedMessages } from '@/lib/utils/flatten-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = ImportConfirmBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const result = await new ImportService(ctx).apply({
      files: parsed.data.files.map((f) => ({ lang: f.lang, json: f.json as NestedMessages })),
      apply: parsed.data.apply,
    });
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);
