import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import forge from 'node-forge';
import type { CaKeyPair } from './root-ca';

const userCertCreate = vi.fn().mockResolvedValue({});
const userCertFindFirst = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: {
    userCertificate: {
      create: (...a: unknown[]) => userCertCreate(...a),
      findFirst: (...a: unknown[]) => userCertFindFirst(...a),
    },
  },
}));

// Intermediate CA is the signing parent — real forge fixture.
const getIntermediateCa = vi.fn<() => Promise<CaKeyPair>>();
vi.mock('./intermediate-ca', () => ({ getIntermediateCa: () => getIntermediateCa() }));

import { issueUserCertificate, getActiveUserCertificate } from './certificate';

function buildCa(cn: string): CaKeyPair {
  const kp = forge.pki.rsa.generateKeyPair({ bits: 2048 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = kp.publicKey;
  cert.serialNumber = '02';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 1e10);
  const attrs = [{ name: 'commonName', value: cn }, { name: 'organizationName', value: 'TestOrg' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([{ name: 'basicConstraints', cA: true }, { name: 'subjectKeyIdentifier' }]);
  cert.sign(kp.privateKey, forge.md.sha256.create());
  return { certificate: cert, privateKey: kp.privateKey, certificatePem: forge.pki.certificateToPem(cert) };
}

let intCa: CaKeyPair;
beforeAll(() => { intCa = buildCa('TestOrg Intermediate CA'); });

beforeEach(() => {
  userCertCreate.mockReset().mockResolvedValue({});
  userCertFindFirst.mockReset();
  getIntermediateCa.mockReset().mockResolvedValue(intCa);
  process.env.PKI_PASSPHRASE = 'test-pass';
  process.env.PKI_ORG_NAME = 'TestOrg';
  process.env.PKI_COUNTRY = 'BO';
});

describe('issueUserCertificate', () => {
  it('issues a real leaf cert + P12 bundle and persists it', async () => {
    const result = await issueUserCertificate('user-1', 'Ada Lovelace');

    expect(result.serialNumber).toMatch(/^[0-9A-F]+$/);
    expect(result.p12Bundle).toBeInstanceOf(Buffer);
    expect(result.p12Bundle.length).toBeGreaterThan(0);

    // Leaf cert shape: subject CN = commonName, issuer = intermediate, ~1y, non-CA.
    const cert = forge.pki.certificateFromPem(result.certificatePem);
    expect(cert.subject.getField('CN')?.value).toBe('Ada Lovelace');
    expect(cert.issuer.getField('CN')?.value).toBe('TestOrg Intermediate CA');
    const days = (result.validTo.getTime() - result.validFrom.getTime()) / (24 * 3600 * 1000);
    expect(Math.round(days)).toBe(365);
    const bc = cert.getExtension('basicConstraints') as { cA?: boolean } | undefined;
    expect(bc?.cA).toBe(false);

    // The P12 is parseable with the passphrase and contains the user key.
    const p12Asn1 = forge.asn1.fromDer(result.p12Bundle.toString('binary'));
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, 'test-pass');
    const keyBagOid = forge.pki.oids.pkcs8ShroudedKeyBag as string;
    const keyBags = p12.getBags({ bagType: keyBagOid });
    expect((keyBags[keyBagOid] ?? []).length).toBeGreaterThan(0);

    // Persisted with the same serial + ACTIVE status.
    const data = userCertCreate.mock.calls[0]![0].data;
    expect(data).toMatchObject({ userId: 'user-1', status: 'ACTIVE', serialNumber: result.serialNumber });
  }, 30_000);

  it('throws when PKI_PASSPHRASE is unset (before touching the CA)', async () => {
    delete process.env.PKI_PASSPHRASE;
    await expect(issueUserCertificate('u1', 'x')).rejects.toThrow(/PKI_PASSPHRASE/);
    expect(getIntermediateCa).not.toHaveBeenCalled();
    expect(userCertCreate).not.toHaveBeenCalled();
  });

  it('propagates a missing-intermediate-CA error', async () => {
    getIntermediateCa.mockRejectedValue(new Error('Intermediate CA not found'));
    await expect(issueUserCertificate('u1', 'x')).rejects.toThrow(/Intermediate CA not found/);
    expect(userCertCreate).not.toHaveBeenCalled();
  });
});

describe('getActiveUserCertificate', () => {
  it('returns the active cert for the user', async () => {
    userCertFindFirst.mockResolvedValue({ id: 'c1', userId: 'u1', status: 'ACTIVE' });
    await expect(getActiveUserCertificate('u1')).resolves.toMatchObject({ id: 'c1' });
    expect(userCertFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', status: 'ACTIVE' } }),
    );
  });

  it('throws when the user has no active cert', async () => {
    userCertFindFirst.mockResolvedValue(null);
    await expect(getActiveUserCertificate('nobody')).rejects.toThrow(/No active certificate/);
  });
});
