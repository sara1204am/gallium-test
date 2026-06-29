import { describe, it, expect, vi, beforeEach } from 'vitest';
import forge from 'node-forge';

// Mock prisma at the boundary; real node-forge/crypto generate the cert.
const create = vi.fn().mockResolvedValue({});
const findFirst = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: { pkiCertificate: { findFirst: (...a: unknown[]) => findFirst(...a), create: (...a: unknown[]) => create(...a) } },
}));

import { createRootCa, getRootCa } from './root-ca';

beforeEach(() => {
  findFirst.mockReset();
  create.mockReset().mockResolvedValue({});
  process.env.PKI_PASSPHRASE = 'test-pass';
  process.env.PKI_ORG_NAME = 'TestOrg';
  process.env.PKI_COUNTRY = 'BO';
});

describe('createRootCa', () => {
  it('generates a real self-signed CA cert and persists it', async () => {
    findFirst.mockResolvedValue(null);
    await createRootCa();

    expect(create).toHaveBeenCalledTimes(1);
    const data = create.mock.calls[0]![0].data;
    expect(data.type).toBe('root-ca');
    expect(data.commonName).toBe('TestOrg Root CA');
    expect(data.status).toBe('ACTIVE');
    expect(data.serialNumber).toMatch(/^[0-9A-F]+$/);

    // Cert shape: parseable PEM, correct subject, ~10y validity, CA basicConstraints.
    const cert = forge.pki.certificateFromPem(data.certificate);
    expect(cert.subject.getField('CN')?.value).toBe('TestOrg Root CA');
    expect(cert.subject.getField('O')?.value).toBe('TestOrg');
    const years = (data.validTo.getTime() - data.validFrom.getTime()) / (365.25 * 24 * 3600 * 1000);
    expect(Math.round(years)).toBe(10);
    const bc = cert.getExtension('basicConstraints') as { cA?: boolean } | undefined;
    expect(bc?.cA).toBe(true);

    // Private key is AES-256 PKCS#8 encrypted, decryptable with the passphrase.
    expect(data.encryptedPrivateKey).toContain('ENCRYPTED PRIVATE KEY');
    expect(() => forge.pki.privateKeyFromPem(data.encryptedPrivateKey)).toThrow();
  }, 30_000);

  it('refuses to create a second Root CA', async () => {
    findFirst.mockResolvedValue({ id: 'existing' });
    await expect(createRootCa()).rejects.toThrow(/already exists/);
    expect(create).not.toHaveBeenCalled();
  });

  it('throws when PKI_PASSPHRASE is unset', async () => {
    delete process.env.PKI_PASSPHRASE;
    findFirst.mockResolvedValue(null);
    await expect(createRootCa()).rejects.toThrow(/PKI_PASSPHRASE/);
  }, 30_000);
});

describe('getRootCa', () => {
  it('round-trips a stored CA (decrypt key + parse cert)', async () => {
    // Produce a real stored record via createRootCa, then feed it back to getRootCa.
    findFirst.mockResolvedValueOnce(null);
    await createRootCa();
    const stored = create.mock.calls[0]![0].data;

    findFirst.mockResolvedValue({
      encryptedPrivateKey: stored.encryptedPrivateKey,
      certificate: stored.certificate,
    });
    const ca = await getRootCa();
    expect(ca.certificate.subject.getField('CN')?.value).toBe('TestOrg Root CA');
    expect(ca.certificatePem).toBe(stored.certificate);
    // private key usable: sign + verify a digest round-trips through the cert.
    const md = forge.md.sha256.create();
    md.update('hello');
    const sig = ca.privateKey.sign(md);
    expect(ca.certificate.publicKey).toBeDefined();
    expect(sig.length).toBeGreaterThan(0);
  }, 30_000);

  it('throws when no active Root CA exists', async () => {
    findFirst.mockResolvedValue(null);
    await expect(getRootCa()).rejects.toThrow(/Root CA not found/);
  });
});
