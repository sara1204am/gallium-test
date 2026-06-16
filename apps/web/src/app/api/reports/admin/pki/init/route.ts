import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { requirePkiAdmin } from '@/server/services/report-acl.service';
import { initCaHierarchy } from '@/server/services/report-pki.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims }) => {
  // P1-3: fine-grained ACL (report:pki admin). Seeded for role:admin.
  await requirePkiAdmin({ userId: claims.sub, roles: claims.roles });

  if (!process.env.PKI_PASSPHRASE) {
    return httpError(400, 'pki_passphrase_missing', 'PKI_PASSPHRASE env var is not set');
  }

  try {
    const { createdRoot, createdIntermediate } = await initCaHierarchy();
    return json({ initialized: true, createdRoot, createdIntermediate });
  } catch (e) {
    return httpError(500, 'pki_init_failed', e instanceof Error ? e.message : 'PKI init failed');
  }
}, { csrf: true });
