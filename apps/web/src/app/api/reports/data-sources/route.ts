// GET /api/reports/data-sources
//
// Lists the bindable report data sources — the `runner.ts` query whitelist,
// each with its `ColumnMeta[]` descriptor. The Report Designer inspector and
// the AI layout suggester bind canvas elements against this list
// (REPORT_DESIGNER_DESIGN §6).
//
// Response: a JSON array of { queryKey, label, columns }.
//
// Auth: withAuth (read — authenticated user only, no extra role check).
// CSRF: not required (GET / read-only).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listQueryKeysWithColumns } from '@/server/reports/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const sources = listQueryKeysWithColumns().map((q) => ({
    queryKey: q.key,
    label: q.label,
    columns: q.columns,
  }));

  return json(sources);
}, { csrf: false });
