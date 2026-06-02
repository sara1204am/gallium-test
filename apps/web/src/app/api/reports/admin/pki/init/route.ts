import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { requirePkiAdmin } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims }) => {
  // P1-3: fine-grained ACL (report:pki admin). Seeded for role:admin. Replaces
  // the coarse role-array gate with service-layer enforcement (also honors
  // user-level grants). The internal /sign endpoint stays secret-guarded.
  await requirePkiAdmin({ userId: claims.sub, roles: claims.roles });

  // PKI initialization is handled out-of-band via the pki-init.ts script.
  // This endpoint acknowledges the request and returns success if PKI_INITIALIZED=true.
  const initialized = process.env.PKI_INITIALIZED === 'true';
  if (!initialized) {
    return json({ message: 'Run `pnpm pki:init` on the server to initialize the PKI.' }, 202);
  }
  return json({ initialized: true });
}, { csrf: true });
