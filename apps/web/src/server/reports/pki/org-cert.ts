import { prisma } from '@/server/prisma';
import {
  resolveSigningCert as resolveSigningCertShared,
  type SigningCert,
  type PkiCertStore,
} from '@ga10/shared/reports/pki/cert';
import { getReportSettings } from '../settings/get-settings';

// Cert generation/parsing logic lives in @ga10/shared (shared with the worker).
// This thin adapter wires the shared resolver to the web app's Prisma client.
export { generateSelfSignedP12, readP12Meta } from '@ga10/shared/reports/pki/cert';
export type { SigningCert } from '@ga10/shared/reports/pki/cert';

// Prisma-backed store for the persisted dev (self-signed) signing cert.
const store: PkiCertStore = {
  async findActiveCert() {
    const c = await prisma.pkiCertificate.findFirst({
      where: { type: 'org-signing', status: 'ACTIVE', validTo: { gt: new Date() } },
    });
    return c
      ? { encryptedPrivateKey: c.encryptedPrivateKey, serialNumber: c.serialNumber, commonName: c.commonName }
      : null;
  },
  async persistCert(row) {
    await prisma.pkiCertificate.create({
      data: {
        type: 'org-signing',
        commonName: row.commonName,
        certificate: '',
        encryptedPrivateKey: row.encryptedPrivateKey,
        serialNumber: row.serialNumber,
        validFrom: row.validFrom,
        validTo: row.validTo,
        status: 'ACTIVE',
      },
    });
  },
};

/** Resolve the org signing cert (env P12 in prod, persisted self-signed in dev).
 * Org name + country for the cert subject come from the report settings. */
export async function resolveSigningCert(): Promise<SigningCert> {
  const settings = await getReportSettings();
  return resolveSigningCertShared(store, {
    orgName: settings.pkiOrgName,
    country: settings.pkiCountry,
  });
}
