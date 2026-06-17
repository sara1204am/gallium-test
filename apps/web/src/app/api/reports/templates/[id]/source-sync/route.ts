import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import { syncImportedTemplate, dismissSourceUpdate } from '@/server/services/report-marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// BL-05: act on the "source updated" notice of an imported template.
//   sync   → pull the source's current content into this copy (destructive; UI confirms)
//   ignore → dismiss until the source changes again
const bodySchema = z.object({ action: z.enum(['sync', 'ignore']) }).strict();

export const PATCH = withAuth<{ id: string }>(async ({ req, params, claims }) => {
  const { id } = await params;
  const { action } = bodySchema.parse(await req.json());
  const auth = { userId: claims.sub, roles: claims.roles };

  if (action === 'sync') return json(await syncImportedTemplate(id, auth));
  return json(await dismissSourceUpdate(id, auth));
}, { csrf: true });
