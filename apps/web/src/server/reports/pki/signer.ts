import crypto from 'node:crypto';
import forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SignPdf, Signer } from '@signpdf/signpdf';
import { findByteRange, SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import { prisma } from '@/server/prisma';
import { isCertificateRevoked } from './revocation';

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

    // Extract the content to sign from byte ranges (PDF spec requirement)
    const { byteRange } = findByteRange(pdfBuffer);
    const [pos1, len1, pos2, len2] = byteRange.map(Number) as [number, number, number, number];
    const contentToSign = Buffer.concat([
      pdfBuffer.subarray(pos1, pos1 + len1),
      pdfBuffer.subarray(pos2, pos2 + len2),
    ]);

    // Build detached PKCS7 signature with node-forge
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(contentToSign.toString('binary'));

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

export interface SignOptions {
  userId: string;
  generatedReportId: string;
  reason?: string;
}

export interface SignResult {
  signedPdf: Buffer;
  hash: string;
}

export async function signPdfReport(
  pdfBuffer: Buffer,
  options: SignOptions,
): Promise<SignResult> {
  const passphrase = process.env.PKI_PASSPHRASE;
  if (!passphrase) throw new Error('PKI_PASSPHRASE env var is not set');

  const { userId, generatedReportId, reason = 'Report certification' } = options;

  const userCert = await prisma.userCertificate.findFirst({
    where: { userId, status: 'ACTIVE' },
    orderBy: { validFrom: 'desc' },
  });
  if (!userCert) throw new Error(`No active certificate found for user ${userId}`);

  if (new Date() > userCert.validTo) {
    throw new Error(`Certificate for user ${userId} has expired`);
  }

  const revoked = await isCertificateRevoked(userCert.serialNumber);
  if (revoked) throw new Error(`Certificate for user ${userId} has been revoked`);

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const lastPage = pages[pages.length - 1];

  pdflibAddPlaceholder({
    pdfDoc,
    pdfPage: lastPage,
    reason,
    contactInfo: `userId:${userId}`,
    name: userCert.certificate.match(/CN=([^,\n]+)/)?.[1] ?? userId,
    location: process.env.PKI_ORG_NAME ?? 'Gallium-10',
    subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
    signatureLength: 8192,
  });

  const pdfWithPlaceholder = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

  const p12Buffer = Buffer.isBuffer(userCert.p12Bundle)
    ? userCert.p12Bundle
    : Buffer.from(userCert.p12Bundle);

  const signer = new P12Signer(p12Buffer, passphrase);
  const signedPdf = await new SignPdf().sign(pdfWithPlaceholder, signer);

  const hash = crypto.createHash('sha256').update(signedPdf).digest('hex');

  await prisma.signatureAuditLog.create({
    data: {
      userId,
      generatedReportId,
      documentHash: hash,
      certificateSerial: userCert.serialNumber,
      reason,
    },
  });

  return { signedPdf, hash };
}
