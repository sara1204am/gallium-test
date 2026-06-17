import crypto from 'node:crypto';
import forge from 'node-forge';
import { prisma } from '@/server/prisma';
import { getIntermediateCa } from './intermediate-ca';

export interface IssuedCertificate {
  certificatePem: string;
  p12Bundle: Buffer;
  serialNumber: string;
  validFrom: Date;
  validTo: Date;
}

export async function issueUserCertificate(
  userId: string,
  commonName: string,
): Promise<IssuedCertificate> {
  const passphrase = process.env.PKI_PASSPHRASE;
  if (!passphrase) throw new Error('PKI_PASSPHRASE env var is not set');

  const intermediateCa = await getIntermediateCa();

  const keyPair = await new Promise<forge.pki.rsa.KeyPair>((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits: 2048, workers: -1 }, (err, kp) => {
      if (err) reject(err); else resolve(kp);
    });
  });

  const cert = forge.pki.createCertificate();
  cert.publicKey = keyPair.publicKey;
  cert.serialNumber = crypto.randomBytes(16).toString('hex').toUpperCase();

  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now.getTime() + 365 * 24 * 3600 * 1000);

  cert.setSubject([
    { name: 'commonName', value: commonName },
    { name: 'organizationName', value: process.env.PKI_ORG_NAME ?? 'Gallium-10' },
    { name: 'countryName', value: process.env.PKI_COUNTRY ?? 'BO' },
  ]);
  cert.setIssuer(intermediateCa.certificate.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true, critical: true },
    { name: 'extKeyUsage', emailProtection: true },
    { name: 'subjectKeyIdentifier' },
    {
      name: 'authorityKeyIdentifier',
      keyIdentifier: intermediateCa.certificate.generateSubjectKeyIdentifier().getBytes(),
    },
  ]);
  cert.sign(intermediateCa.privateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);

  // Build P12 bundle (includes user cert + intermediate cert chain, encrypted with passphrase)
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    keyPair.privateKey,
    [cert, intermediateCa.certificate],
    passphrase,
    { algorithm: '3des', generateLocalKeyId: true, friendlyName: commonName },
  );
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Buffer = Buffer.from(p12Der, 'binary');

  await prisma.userCertificate.create({
    data: {
      userId,
      certificate: certPem,
      p12Bundle: p12Buffer,
      serialNumber: cert.serialNumber,
      validFrom: cert.validity.notBefore,
      validTo: cert.validity.notAfter,
      status: 'ACTIVE',
    },
  });

  return {
    certificatePem: certPem,
    p12Bundle: p12Buffer,
    serialNumber: cert.serialNumber,
    validFrom: cert.validity.notBefore,
    validTo: cert.validity.notAfter,
  };
}

export async function getActiveUserCertificate(userId: string) {
  const cert = await prisma.userCertificate.findFirst({
    where: { userId, status: 'ACTIVE' },
    orderBy: { validFrom: 'desc' },
  });
  if (!cert) throw new Error(`No active certificate found for user ${userId}`);
  return cert;
}
