// GET /api/reports/templates
//
// Lists the predefined report canvas templates.
// The response is a JSON array of:
//   { id, name, description, queryKey, canvas: ReportCanvas }
//
// Canvas objects are Zod-validated at module-load time in report-templates.ts,
// so they are always structurally correct here.
//
// Auth: withAuth (read — authenticated user only, no extra role check).
// CSRF: not required (GET / read-only).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { REPORT_TEMPLATES } from '@/server/reports/report-templates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  // Return a client-safe projection (omit the full canvas if the caller only
  // needs the list; the client can request a specific template for its canvas).
  const list = REPORT_TEMPLATES.map(({ id, name, description, queryKey, canvas }) => ({
    id,
    name,
    description,
    queryKey,
    canvas,
  }));

  return json(list);
}, { csrf: false });
