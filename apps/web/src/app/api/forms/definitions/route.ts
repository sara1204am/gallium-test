// GET /api/forms/definitions — offline-cache feed.
//
// Returns every active form definition rendered as a
// `SerializedFormDefinition` ({ formId, version, schema }). The web client's
// periodic-sync engine calls this endpoint, persists the response in IndexedDB
// (Dexie `formDefinitions`), and serves the cached schemas to
// `Ga10FormsRenderer` while offline.
//
// Auth pattern matches `GET /api/forms`: `withAuth(handler)` with no extra
// options. Fine-grained ACL (`form:* read`) is enforced inside the service
// (`listPublishedDefinitions`) so unauthorised callers get a typed 403.
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listPublishedDefinitions } from '@/server/services/form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  const items = await listPublishedDefinitions(ctx, claims.roles);
  return json({ items });
});
