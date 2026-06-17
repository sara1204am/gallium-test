import crypto from 'node:crypto';
import forge from 'node-forge';
import { encryptPrivateKey, decryptPrivateKey } from './crypto-util';

// Organization signing-certificate resolution, shared by the web app and the
// worker so both sign in-process with identical logic. Prisma-agnostic: the host
// app injects a tiny `PkiCertStore` adapter backed by its own Prisma client, so
// this module pulls in no app-specific dependency and stays out of the client
// bundle (imported only via the deep subpath, never the package index).

const OID_CERT_BAG = '1.2.840.113549.1.12.10.1.3';
const FIVE_YEARS_MS = 5 * 365.25 * 24 * 3600 * 1000;

export interface SigningCert {
  p12: Buffer;
  passphrase: string;
  serialNumber: string;
  commonName: string;
}

/** A persisted (dev) self-signed cert as the store hands it back. */
export interface StoredSigningCert {
  encryptedPrivateKey: string;
  serialNumber: string;
  commonName: string;
}

/**
 * Persistence adapter the host app implements with its own Prisma client. Keeps
 * this module free of any `@prisma/client` coupling.
 */
export interface PkiCertStore {
  /** The active, non-expired persisted dev signing cert, or null. */
  findActiveCert(): Promise<StoredSigningCert | null>;
  /** Persist a freshly generated dev signing cert (private key already encrypted). */
  persistCert(row: {
    commonName: string;
    encryptedPrivateKey: string;
    serialNumber: string;
    validFrom: Date;
    validTo: Date;
  }): Promise<void>;
}

/** Organization / country for the cert subject. Resolution order: explicit
 * override (from the DB-backed report settings) → env → built-in default. */
export interface OrgIdentity {
  orgName?: string;
  /** ISO-3166 alpha-2; emitted as the subject `C=` field when present. */
  country?: string;
}

function resolveOrgName(override?: string): string {
  return override?.trim() || process.env.PKI_ORG_NAME?.trim() || 'Gallium-10';
}

function resolveCountry(override?: string): string | undefined {
  const c = (override ?? process.env.PKI_COUNTRY)?.trim();
  return c ? c.toUpperCase().slice(0, 2) : undefined;
}

/**
 * Generate a self-signed RSA-2048 signing certificate bundled as a P12 (3DES, 5y validity).
 * Used for the dev fallback when no organization P12 is provided via env.
 */
export function generateSelfSignedP12(
  commonName: string,
  passphrase: string,
  identity: OrgIdentity = {},
): SigningCert {
  const keyPair = forge.pki.rsa.generateKeyPair({ bits: 2048 });

  const cert = forge.pki.createCertificate();
  cert.publicKey = keyPair.publicKey;
  const serialNumber = crypto.randomBytes(16).toString('hex');
  cert.serialNumber = serialNumber;

  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now.getTime() + FIVE_YEARS_MS);

  const country = resolveCountry(identity.country);
  const attrs = [
    { name: 'commonName', value: commonName },
    { name: 'organizationName', value: resolveOrgName(identity.orgName) },
    ...(country ? [{ name: 'countryName', value: country }] : []),
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true, critical: true },
    { name: 'extKeyUsage', emailProtection: true },
    { name: 'subjectKeyIdentifier' },
  ]);
  cert.sign(keyPair.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keyPair.privateKey, [cert], passphrase, {
    algorithm: '3des',
  });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12 = Buffer.from(p12Der, 'binary');

  return { p12, passphrase, serialNumber, commonName };
}

/** Parse a P12 and read the serial number + common name of its first certificate. */
export function readP12Meta(
  p12: Buffer,
  passphrase: string,
): { serialNumber: string; commonName: string; validTo: Date } {
  const asn1 = forge.asn1.fromDer(p12.toString('binary'));
  const parsed = forge.pkcs12.pkcs12FromAsn1(asn1, passphrase);
  const certBags = parsed.getBags({ bagType: OID_CERT_BAG })[OID_CERT_BAG] ?? [];
  const cert = certBags[0]?.cert;
  if (!cert) throw new Error('readP12Meta: no certificate found in P12 bundle');
  const cnField = cert.subject.getField('CN');
  const commonName =
    typeof cnField?.value === 'string' && cnField.value ? cnField.value : 'Gallium-10 Signer';
  return { serialNumber: cert.serialNumber, commonName, validTo: cert.validity.notAfter };
}

/**
 * Resolve the organization signing certificate.
 *
 * - Production: read the P12 from `SIGNING_P12_BASE64` (+ `SIGNING_P12_PASSPHRASE`).
 * - Development: reuse the persisted self-signed `org-signing` cert via `store`,
 *   or generate and persist one (encrypted with `PKI_PASSPHRASE`) on first use.
 */
export async function resolveSigningCert(
  store: PkiCertStore,
  identity: OrgIdentity = {},
): Promise<SigningCert> {
  const envP12 = process.env.SIGNING_P12_BASE64;
  if (envP12) {
    const p12 = Buffer.from(envP12, 'base64');
    const passphrase = process.env.SIGNING_P12_PASSPHRASE ?? '';
    const { serialNumber, commonName, validTo } = readP12Meta(p12, passphrase);
    if (validTo.getTime() < Date.now()) {
      throw new Error('SIGNING_P12 certificate has expired');
    }
    return { p12, passphrase, serialNumber, commonName };
  }

  const passphrase = process.env.PKI_PASSPHRASE;
  if (!passphrase) throw new Error('PKI_PASSPHRASE env var is not set');

  // Only reuse a non-expired active cert; an expired one is skipped so a fresh
  // self-signed P12 is generated below.
  const existing = await store.findActiveCert();
  if (existing) {
    const p12 = decryptPrivateKey(existing.encryptedPrivateKey, passphrase);
    return {
      p12,
      passphrase,
      serialNumber: existing.serialNumber,
      commonName: existing.commonName,
    };
  }

  const signing = generateSelfSignedP12(
    `${resolveOrgName(identity.orgName)} Dev Signer`,
    passphrase,
    identity,
  );
  const now = new Date();
  await store.persistCert({
    commonName: signing.commonName,
    encryptedPrivateKey: encryptPrivateKey(signing.p12, passphrase),
    serialNumber: signing.serialNumber,
    validFrom: now,
    validTo: new Date(now.getTime() + FIVE_YEARS_MS),
  });

  return signing;
}
