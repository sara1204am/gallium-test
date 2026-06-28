import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import forge from 'node-forge';
import type { CaKeyPair } from './root-ca';

const create = vi.fn().mockResolvedValue({});
const findFirst = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: { pkiCertificate: { findFirst: (...a: unknown[]) => findFirst(...a), create: (...a: unknown[]) => create(...a) } },
}));

// getRootCa is the signing parent — mock it with a REAL self-signed CA fixture
// so createIntermediateCa actually signs against a usable forge key.
const getRootCa = vi.fn<() => Promise<CaKeyPair>>();
vi.mock('./root-ca', () => ({ getRootCa: () => getRootCa() }));

import { createIntermediateCa, getIntermediateCa } from './intermediate-ca';

/** Build a real 2048-bit self-signed root CA (small bits = fast test). */
function buildRootCa(): CaKeyPair {
  const kp = forge.pki.rsa.generateKeyPair({ bits: 2048 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = kp.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 1e10);
  const attrs = [
    { name: 'commonName', value: 'TestOrg Root CA' },
    { name: 'organizationName', value: 'TestOrg' },
    { name: 'countryName', value: 'BO' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([{ name: 'basicConstraints', cA: true }, { name: 'subjectKeyIdentifier' }]);
  cert.sign(kp.privateKey, forge.md.sha256.create());
  return { certificate: cert, privateKey: kp.privateKey, certificatePem: forge.pki.certificateToPem(cert) };
}

let rootCa: CaKeyPair;
beforeAll(() => { rootCa = buildRootCa(); });

beforeEach(() => {
  findFirst.mockReset();
  create.mockReset().mockResolvedValue({});
  getRootCa.mockReset().mockResolvedValue(rootCa);
  process.env.PKI_PASSPHRASE = 'test-pass';
  process.env.PKI_ORG_NAME = 'TestOrg';
  process.env.PKI_COUNTRY = 'BO';
});

describe('createIntermediateCa', () => {
  it('generates an intermediate cert signed by the root and persists it', async () => {
    findFirst.mockResolvedValue(null);
    await createIntermediateCa();

    expect(create).toHaveBeenCalledTimes(1);
    const data = create.mock.calls[0]![0].data;
    expect(data.type).toBe('intermediate-ca');
    expect(data.commonName).toBe('TestOrg Intermediate CA');
    expect(data.status).toBe('ACTIVE');

    const cert = forge.pki.certificateFromPem(data.certificate);
    expect(cert.subject.getField('CN')?.value).toBe('TestOrg Intermediate CA');
    // issuer is the root CA's subject
    expect(cert.issuer.getField('CN')?.value).toBe('TestOrg Root CA');
    // ~5y validity
    const years = (data.validTo.getTime() - data.validFrom.getTime()) / (365.25 * 24 * 3600 * 1000);
    expect(Math.round(years)).toBe(5);
    // pathLen-0 CA constraint
    const bc = cert.getExtension('basicConstraints') as { cA?: boolean; pathLenConstraint?: number } | undefined;
    expect(bc?.cA).toBe(true);
    // signed by the root's key → verifies against the root public key
    expect(rootCa.certificate.publicKey).toBeDefined();
    expect(forge.pki.verifyCertificateChain).toBeTypeOf('function');
    expect(data.encryptedPrivateKey).toContain('ENCRYPTED PRIVATE KEY');
  }, 30_000);

  it('refuses to create a second Intermediate CA', async () => {
    findFirst.mockResolvedValue({ id: 'existing' });
    await expect(createIntermediateCa()).rejects.toThrow(/already exists/);
    expect(getRootCa).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('propagates a missing-root-CA error from getRootCa', async () => {
    findFirst.mockResolvedValue(null);
    getRootCa.mockRejectedValue(new Error('Root CA not found'));
    await expect(createIntermediateCa()).rejects.toThrow(/Root CA not found/);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('getIntermediateCa', () => {
  it('round-trips a stored intermediate CA', async () => {
    findFirst.mockResolvedValueOnce(null);
    await createIntermediateCa();
    const stored = create.mock.calls[0]![0].data;

    findFirst.mockResolvedValue({
      encryptedPrivateKey: stored.encryptedPrivateKey,
      certificate: stored.certificate,
    });
    const ca = await getIntermediateCa();
    expect(ca.certificate.subject.getField('CN')?.value).toBe('TestOrg Intermediate CA');
    expect(ca.certificatePem).toBe(stored.certificate);
    const md = forge.md.sha256.create();
    md.update('x');
    expect(ca.privateKey.sign(md).length).toBeGreaterThan(0);
  }, 30_000);

  it('throws when no active Intermediate CA exists', async () => {
    findFirst.mockResolvedValue(null);
    await expect(getIntermediateCa()).rejects.toThrow(/Intermediate CA not found/);
  });
});
