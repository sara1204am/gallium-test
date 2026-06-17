import crypto from 'node:crypto';
import forge from 'node-forge';
import { prisma } from '@/server/prisma';

export interface CaKeyPair {
  certificate: forge.pki.Certificate;
  privateKey: forge.pki.rsa.PrivateKey;
  certificatePem: string;
}

function getPassphrase(): string {
  const p = process.env.PKI_PASSPHRASE;
  if (!p) throw new Error('PKI_PASSPHRASE env var is not set');
  return p;
}

// ⚠️ node-forge bug: forge.pki.decryptRsaPrivateKey() with AES-256 returns null silently.
// Always decrypt with crypto.createPrivateKey() first, then convert to forge.
function decryptPrivateKey(encryptedPem: string): forge.pki.rsa.PrivateKey {
  const passphrase = getPassphrase();
  const keyObject = crypto.createPrivateKey({ key: encryptedPem, format: 'pem', passphrase });
  const unencryptedPem = keyObject.export({ type: 'pkcs1', format: 'pem' }) as string;
  return forge.pki.privateKeyFromPem(unencryptedPem);
}

function encryptPrivateKey(forgeKey: forge.pki.rsa.PrivateKey): string {
  const passphrase = getPassphrase();
  const unencryptedPem = forge.pki.privateKeyToPem(forgeKey);
  const keyObject = crypto.createPrivateKey({ key: unencryptedPem, format: 'pem' });
  return keyObject.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase }) as string;
}

export async function getRootCa(): Promise<CaKeyPair> {
  const record = await prisma.pkiCertificate.findFirst({
    where: { type: 'root-ca', status: 'ACTIVE' },
  });
  if (!record) throw new Error('Root CA not found. Run: pnpm --filter @ga10/web tsx scripts/pki-init.ts');

  const privateKey = decryptPrivateKey(record.encryptedPrivateKey);
  const certificate = forge.pki.certificateFromPem(record.certificate);
  return { certificate, privateKey, certificatePem: record.certificate };
}

export async function createRootCa(): Promise<void> {
  const existing = await prisma.pkiCertificate.findFirst({ where: { type: 'root-ca' } });
  if (existing) throw new Error('Root CA already exists. Only one Root CA is supported.');

  const orgName = process.env.PKI_ORG_NAME ?? 'Gallium-10';
  const country = process.env.PKI_COUNTRY ?? 'BO';

  const keyPair = await new Promise<forge.pki.rsa.KeyPair>((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits: 4096, workers: -1 }, (err, kp) => {
      if (err) reject(err); else resolve(kp);
    });
  });

  const cert = forge.pki.createCertificate();
  cert.publicKey = keyPair.publicKey;
  cert.serialNumber = crypto.randomBytes(16).toString('hex').toUpperCase();

  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now.getTime() + 10 * 365.25 * 24 * 3600 * 1000);

  const attrs = [
    { name: 'commonName', value: `${orgName} Root CA` },
    { name: 'organizationName', value: orgName },
    { name: 'countryName', value: country },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' },
  ]);
  cert.sign(keyPair.privateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);
  const encryptedKeyPem = encryptPrivateKey(keyPair.privateKey);

  await prisma.pkiCertificate.create({
    data: {
      type: 'root-ca',
      commonName: `${orgName} Root CA`,
      certificate: certPem,
      encryptedPrivateKey: encryptedKeyPem,
      serialNumber: cert.serialNumber,
      validFrom: cert.validity.notBefore,
      validTo: cert.validity.notAfter,
      status: 'ACTIVE',
    },
  });
}
