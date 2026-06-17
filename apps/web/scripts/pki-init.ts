/**
 * One-shot PKI initialization script.
 * Creates Root CA and Intermediate CA in the database.
 *
 * Usage:
 *   pnpm --filter @ga10/web tsx scripts/pki-init.ts
 *   pnpm --filter @ga10/web tsx scripts/pki-init.ts --dry-run
 *
 * Prerequisites:
 *   - PKI_PASSPHRASE env var must be set
 *   - DATABASE_URL must point to a migrated database
 */
import { createRootCa, getRootCa } from '../src/server/reports/pki/root-ca.js';
import { createIntermediateCa, getIntermediateCa } from '../src/server/reports/pki/intermediate-ca.js';
import { prisma } from '../src/server/prisma.js';

const isDryRun = process.argv.includes('--dry-run');

function log(msg: string): void {
  // eslint-disable-next-line no-console
  console.log(`[pki-init] ${msg}`);
}

async function main(): Promise<void> {
  if (!process.env.PKI_PASSPHRASE) {
    throw new Error('PKI_PASSPHRASE env var is not set. Cannot initialize PKI.');
  }

  if (isDryRun) {
    log('Dry-run mode — no database writes will occur.');
    log('Checking env vars and DB connectivity...');
    await prisma.$queryRaw`SELECT 1`;
    log('DB connection: OK');
    log('PKI_PASSPHRASE: SET');
    log(`PKI_ORG_NAME: ${process.env.PKI_ORG_NAME ?? '(default: Gallium-10)'}`);
    log(`PKI_COUNTRY: ${process.env.PKI_COUNTRY ?? '(default: BO)'}`);
    log('Dry-run complete. Ready to initialize PKI.');
    return;
  }

  // Check if Root CA already exists
  const existingRoot = await prisma.pkiCertificate.findFirst({ where: { type: 'root-ca' } });
  if (existingRoot) {
    log('Root CA already exists — skipping creation.');
  } else {
    log('Generating Root CA (RSA 4096-bit, 10 years)… this may take a moment.');
    await createRootCa();
    log('Root CA created and stored in database.');
  }

  // Verify Root CA is loadable
  const rootCa = await getRootCa();
  log(`Root CA: ${rootCa.certificate.subject.getField('CN')?.value ?? 'unknown'}`);

  // Check if Intermediate CA already exists
  const existingIntermediate = await prisma.pkiCertificate.findFirst({ where: { type: 'intermediate-ca' } });
  if (existingIntermediate) {
    log('Intermediate CA already exists — skipping creation.');
  } else {
    log('Generating Intermediate CA (RSA 2048-bit, 5 years)…');
    await createIntermediateCa();
    log('Intermediate CA created and stored in database.');
  }

  // Verify Intermediate CA is loadable
  const intermediateCa = await getIntermediateCa();
  log(`Intermediate CA: ${intermediateCa.certificate.subject.getField('CN')?.value ?? 'unknown'}`);

  log('PKI initialization complete.');
  log('Set PKI_INITIALIZED=true in your environment to suppress future init warnings.');
}

main()
  .catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[pki-init] FAILED:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
