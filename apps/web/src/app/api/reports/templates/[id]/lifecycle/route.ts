import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import {
  submitForReview,
  approveTemplate,
  rejectTemplate,
  deprecateTemplate,
  restoreTemplate,
} from '@/server/services/report-marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Lifecycle transitions (brief §15.1). ACL + state-machine validation live in
// the service; this handler only parses and dispatches.
const bodySchema = z
  .object({
    action: z.enum(['submit_review', 'approve', 'reject', 'deprecate', 'restore']),
  })
  .strict();

export const PATCH = withAuth<{ id: string }>(async ({ req, params, claims }) => {
  const { id } = await params;
  const { action } = bodySchema.parse(await req.json());
  const auth = { userId: claims.sub, roles: claims.roles };

  switch (action) {
    case 'submit_review':
      return json(await submitForReview(id, auth));
    case 'approve':
      return json(await approveTemplate(id, auth));
    case 'reject':
      return json(await rejectTemplate(id, auth));
    case 'deprecate':
      return json(await deprecateTemplate(id, auth));
    case 'restore':
      return json(await restoreTemplate(id, auth));
  }
}, { csrf: true });
