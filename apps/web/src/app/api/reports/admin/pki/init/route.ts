import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async () => {
  // PKI initialization is handled out-of-band via the pki-init.ts script.
  // This endpoint acknowledges the request and returns success if PKI_INITIALIZED=true.
  const initialized = process.env.PKI_INITIALIZED === 'true';
  if (!initialized) {
    return json({ message: 'Run `pnpm pki:init` on the server to initialize the PKI.' }, 202);
  }
  return json({ initialized: true });
}, { csrf: true, roles: ['admin', 'superadmin'] });
