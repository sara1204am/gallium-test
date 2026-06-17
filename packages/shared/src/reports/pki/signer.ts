import crypto from 'node:crypto';
import forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SignPdf, Signer } from '@signpdf/signpdf';
import { SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import type { SigningCert } from './cert';

// Pure PDF signer (detached PKCS#7 / PAdES, SHA-256) shared by the web app and
// the worker. No prisma, no cert resolution, no audit logging — the caller
// resolves the cert (see ./cert) and persists the audit row. Lives in
// @ga10/shared so both signing paths use one implementation.

// Explicit OID strings to avoid @types/node-forge typing as `string | undefined`
const OID_SHA256       = '2.16.840.1.101.3.4.2.1';
const OID_CONTENT_TYPE = '1.2.840.113549.1.9.3';
const OID_DATA         = '1.2.840.113549.1.7.1';
const OID_MSG_DIGEST   = '1.2.840.113549.1.9.4';
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5';
const OID_PKCS8_SHROUDED = '1.2.840.113549.1.12.10.1.2';
const OID_CERT_BAG     = '1.2.840.113549.1.12.10.1.3';

class P12Signer extends Signer {
  constructor(
    private readonly p12Buffer: Buffer,
    private readonly passphrase: string,
  ) {
    super();
  }

  override async sign(pdfBuffer: Buffer, signingTime?: Date): Promise<Buffer> {
    // Parse P12 — pass binary string directly to forge (Buffer.toString('binary') = Latin-1)
    const p12Der = this.p12Buffer.toString('binary');
    const p12Asn1 = forge.asn1.fromDer(p12Der);
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, this.passphrase);

    const keyBags = p12.getBags({ bagType: OID_PKCS8_SHROUDED });
    const certBags = p12.getBags({ bagType: OID_CERT_BAG });

    const keyBagList = keyBags[OID_PKCS8_SHROUDED] ?? [];
    const certBagList = certBags[OID_CERT_BAG] ?? [];

    if (keyBagList.length === 0) throw new Error('PKI signer: no private key in P12 bundle');
    if (certBagList.length === 0) throw new Error('PKI signer: no certificates in P12 bundle');

    const privateKey = keyBagList[0]!.key as forge.pki.rsa.PrivateKey;
    if (!privateKey) throw new Error('PKI signer: failed to extract private key from P12 bundle');

    const signerCert = certBagList[0]!.cert;
    if (!signerCert) throw new Error('PKI signer: failed to extract signer cert from P12 bundle');

    // SignPdf has already removed the placeholder /Contents region before
    // calling the signer, so the buffer handed to us is exactly the content
    // that must be covered by the detached PKCS#7 signature.
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(pdfBuffer.toString('binary'));

    for (const bag of certBagList) {
      if (bag.cert) p7.addCertificate(bag.cert);
    }

    p7.addSigner({
      key: privateKey,
      certificate: signerCert,
      digestAlgorithm: OID_SHA256,
      authenticatedAttributes: [
        { type: OID_CONTENT_TYPE, value: OID_DATA },
        { type: OID_MSG_DIGEST },
        // forge sets signing time automatically when value is omitted
        { type: OID_SIGNING_TIME, value: (signingTime ?? new Date()).toISOString() },
      ],
    });

    p7.sign({ detached: true });

    const p7Der = forge.asn1.toDer(p7.toAsn1()).getBytes();
    return Buffer.from(p7Der, 'binary');
  }
}

export interface SignPdfOptions {
  /** Embedded in the signature contact info (`userId:<id>`). */
  userId: string;
  reason?: string;
  /** ISO-3166 alpha-2 country, shown as the signature `location` (where signed).
   * Falls back to env, then omitted. The organization is carried by the cert
   * subject (O=) and common name, not by this appearance field. */
  country?: string;
  /** Human signer name shown as the signature `/Name` (visible in the viewer's
   * signature properties). The cert (issued by the organization) stays the
   * authority; this only labels who signed. Falls back to the cert common name. */
  signerName?: string;
}

export interface SignPdfResult {
  signedPdf: Buffer;
  hash: string;
  /** The signing cert's serial — caller records it in the audit log. */
  certificateSerial: string;
}

/**
 * Add a PAdES placeholder to the last page and apply a detached PKCS#7 signature
 * with the given P12 cert. Returns the signed bytes + their sha256.
 */
export async function signPdf(
  pdfBuffer: Buffer,
  cert: SigningCert,
  options: SignPdfOptions,
): Promise<SignPdfResult> {
  const { userId, reason = 'Report certification' } = options;
  // PAdES `location` = where the signing happened → the country code.
  const location = (options.country?.trim() || process.env.PKI_COUNTRY?.trim() || '').toUpperCase();
  // `/Name` = who signed (the person). Falls back to the org cert common name.
  const signerName = options.signerName?.trim() || cert.commonName;

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const lastPage = pages[pages.length - 1];

  pdflibAddPlaceholder({
    pdfDoc,
    pdfPage: lastPage,
    reason,
    contactInfo: `userId:${userId}`,
    name: signerName,
    location,
    subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
    signatureLength: 8192,
  });

  const pdfWithPlaceholder = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

  const signer = new P12Signer(cert.p12, cert.passphrase);
  const signedPdf = await new SignPdf().sign(pdfWithPlaceholder, signer);

  const hash = crypto.createHash('sha256').update(signedPdf).digest('hex');

  return { signedPdf, hash, certificateSerial: cert.serialNumber };
}
