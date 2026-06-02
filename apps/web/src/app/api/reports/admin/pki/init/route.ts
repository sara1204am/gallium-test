import { withAuth } from '@/server/http/with-auth';
import { json, error as httpError } from '@/server/http/response';
import { requirePkiAdmin } from '@/server/services/report-acl.service';
import { createRootCa } from '@/server/reports/pki/root-ca';
import { createIntermediateCa } from '@/server/reports/pki/intermediate-ca';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims }) => {
  // P1-3: fine-grained ACL (report:pki admin). Seeded for role:admin.
  await requirePkiAdmin({ userId: claims.sub, roles: claims.roles });

  if (!process.env.PKI_PASSPHRASE) {
    return httpError(400, 'pki_passphrase_missing', 'PKI_PASSPHRASE env var is not set');
  }

  // Initialize the CA hierarchy in-process (C-5) — Root CA then Intermediate CA.
  // Idempotent: skip whichever already exists so re-running is safe.
  const [rootExists, intExists] = await Promise.all([
    prisma.pkiCertificate.findFirst({ where: { type: 'root-ca' }, select: { id: true } }),
    prisma.pkiCertificate.findFirst({ where: { type: 'intermediate-ca' }, select: { id: true } }),
  ]);

  try {
    if (!rootExists) await createRootCa();
    if (!intExists) await createIntermediateCa();
  } catch (e) {
    return httpError(500, 'pki_init_failed', e instanceof Error ? e.message : 'PKI init failed');
  }

  return json({ initialized: true, createdRoot: !rootExists, createdIntermediate: !intExists });
}, { csrf: true });
