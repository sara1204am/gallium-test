# Firma digital nativa (reemplazo de DocuSeal) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace DocuSeal with an inline, self-hosted signing flow: the user draws/types a visual signature on the generated report PDF (pdf.js), the backend embeds it (pdf-lib) and applies a PKCS#7/PAdES SHA-256 signature using an organization P12, stores it in MinIO, and it verifies via the existing `/verify`.

**Architecture:** Reuse the existing PKI signer (`@signpdf/signpdf` + `node-forge` + `pdf-lib` in `apps/web/src/server/reports/pki`). Add: an org-cert resolver (`resolveSigningCert`, dev auto-generates a self-signed P12), a visual-signature embedder (`embedSignatureImage`), a synchronous sign endpoint, an inline signing UI (`InlineSignPanel`), and rename `docuseal-signature` → `signature-field`. Remove all DocuSeal code/deps/env.

**Tech Stack:** Next.js (App Router) · TypeScript · Prisma/Postgres · node-forge · pdf-lib · @signpdf · pdfjs-dist · signature_pad · MinIO (AWS SDK v3) · Vitest · Playwright.

**Spec:** `docs/superpowers/specs/2026-06-09-native-signature-design.md`

**Conventions (from AGENTS.md):** no `any`; server code under `src/server/*`; all user-visible strings via `useTranslations` + `pnpm --filter @ga10/web i18n:sync`; commit frequently. Run typecheck with `pnpm --filter @ga10/web typecheck` and tests with `pnpm --filter @ga10/web exec vitest run <file>` / `pnpm --filter @ga10/shared exec vitest run <file>`. DB in dev via `prisma db push` (env `DATABASE_URL=postgresql://ga10:ga10dev@localhost:5433/ga10?schema=public`).

---

## File map

**New**
- `apps/web/src/server/reports/pki/org-cert.ts` — `resolveSigningCert()`: org P12 from env, else dev auto-gen self-signed P12 (persisted, encrypted).
- `apps/web/src/server/reports/signature/embed.ts` — `embedSignatureImage()`: draw the PNG into the PDF at the field area (pdf-lib).
- `apps/web/src/server/reports/signature/sign-report.ts` — orchestrator: load unsigned PDF → embed → PKCS#7 sign → store → audit → update `ReportSignature`.
- `apps/web/src/app/api/reports/signature/[generatedReportId]/sign/route.ts` — POST endpoint.
- `apps/web/src/components/reports/signature/SignaturePadCanvas.tsx` — draw (pencil/mouse/touch) → PNG.
- `apps/web/src/components/reports/signature/TypedSignature.tsx` — typed name → cursive → PNG.
- `apps/web/src/components/reports/signature/InlineSignPanel.tsx` — pdf.js viewer + field overlay + tabs + submit. Replaces `DocusealSignatureModal`.
- Tests next to each new module.

**Modify**
- `apps/web/src/server/reports/pki/signer.ts` — `signPdfReport` uses `resolveSigningCert` (org P12) instead of per-user lookup.
- `packages/shared/src/types/reports.ts` — `ElementType`: `'docuseal-signature'` → `'signature-field'`.
- `packages/shared/src/reports/canvas-elements.ts` — rename helpers to `findSignatureField` / `toSignatureArea` / `hasSignatureField` (+ types).
- `packages/shared/src/index.ts` — export renames.
- `apps/web/src/components/reports/designer/elementConfig.ts` — palette entry.
- `apps/web/src/components/reports/designer/elements/ElementRenderer.tsx` + the element render + `PropertiesPanel.tsx` — renamed type.
- `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx` — derive `requiresInteractiveSignature` from `hasSignatureField`.
- `apps/web/prisma/schema.prisma` — `requiresInteractiveSignature` column; `ReportSignature.provider` default `'native'` (docuseal fields nullable).
- `apps/web/src/components/reports/viewer/ReportButton.tsx` (+ `src/hooks/use-report.ts` if needed) — open `InlineSignPanel` instead of DocuSeal modal.
- `apps/worker/src/jobs/report-generate.job.ts` — remove the `requiresDocusealSignature` branch.

**Delete (Phase 4)**
- `apps/worker/src/jobs/docuseal/**`, `apps/web/src/server/reports/docuseal/**`, `apps/web/src/app/api/reports/docuseal/**`, `apps/web/src/components/reports/docuseal/**`, `@docuseal/api` dep, `DOCUSEAL_*` env.

---

## Phase 1 — Backend native signing (no UI)

### Task 1: Organization signing certificate resolver

**Files:**
- Create: `apps/web/src/server/reports/pki/org-cert.ts`
- Test: `apps/web/src/server/reports/pki/org-cert.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// apps/web/src/server/reports/pki/org-cert.test.ts
import { describe, it, expect, beforeAll } from 'vitest';
import forge from 'node-forge';
import { generateSelfSignedP12 } from './org-cert';

describe('generateSelfSignedP12', () => {
  it('produces a P12 that opens with the passphrase and contains a key + cert', () => {
    const { p12, serialNumber, commonName } = generateSelfSignedP12('Gallium-10 Dev Signer', 'pw');
    const asn1 = forge.asn1.fromDer(p12.toString('binary'));
    const parsed = forge.pkcs12.pkcs12FromAsn1(asn1, 'pw');
    const keyBags = parsed.getBags({ bagType: '1.2.840.113549.1.12.10.1.2' })['1.2.840.113549.1.12.10.1.2'] ?? [];
    const certBags = parsed.getBags({ bagType: '1.2.840.113549.1.12.10.1.3' })['1.2.840.113549.1.12.10.1.3'] ?? [];
    expect(keyBags.length).toBeGreaterThan(0);
    expect(certBags.length).toBeGreaterThan(0);
    expect(serialNumber).toMatch(/^[0-9a-fA-F]+$/);
    expect(commonName).toBe('Gallium-10 Dev Signer');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/pki/org-cert.test.ts`
Expected: FAIL — `generateSelfSignedP12` not exported.

- [ ] **Step 3: Implement `org-cert.ts`**

```typescript
// apps/web/src/server/reports/pki/org-cert.ts
import crypto from 'node:crypto';
import forge from 'node-forge';
import { prisma } from '@/server/prisma';
import { encryptPrivateKey, decryptPrivateKey } from './crypto-util'; // see note

const PKCS8_SHROUDED = '1.2.840.113549.1.12.10.1.2';
const CERT_BAG = '1.2.840.113549.1.12.10.1.3';

export interface SigningCert {
  /** P12/PFX bundle (key + cert chain). */
  p12: Buffer;
  /** Passphrase that opens the P12. */
  passphrase: string;
  /** Hex serial of the signing cert (for the audit log). */
  serialNumber: string;
  /** CN of the signing cert (for the signature appearance). */
  commonName: string;
}

/** Build a fresh self-signed cert + key and bundle as a P12. Pure (no I/O). */
export function generateSelfSignedP12(commonName: string, passphrase: string): SigningCert {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  const serialNumber = crypto.randomBytes(16).toString('hex');
  cert.serialNumber = serialNumber;
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 5);
  const attrs = [{ name: 'commonName', value: commonName }, { name: 'organizationName', value: process.env.PKI_ORG_NAME ?? 'Gallium-10' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs); // self-signed
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], passphrase, { algorithm: '3des' });
  const der = forge.asn1.toDer(asn1).getBytes();
  return { p12: Buffer.from(der, 'binary'), passphrase, serialNumber, commonName };
}

/**
 * Resolve the P12 used to sign every report.
 *  1. If `SIGNING_P12_BASE64` is set → use it with `SIGNING_P12_PASSPHRASE` (prod org cert).
 *  2. Else (dev) → reuse a persisted self-signed P12, generating one on first use.
 * No AATL: Acrobat shows "not trusted" but the signature is valid + integrity-verifiable.
 */
export async function resolveSigningCert(): Promise<SigningCert> {
  const b64 = process.env.SIGNING_P12_BASE64;
  if (b64) {
    const passphrase = process.env.SIGNING_P12_PASSPHRASE ?? '';
    const p12 = Buffer.from(b64, 'base64');
    const { serialNumber, commonName } = readP12Meta(p12, passphrase);
    return { p12, passphrase, serialNumber, commonName };
  }
  // Dev: persist a generated P12 in PkiCertificate(type='org-signing'), encrypted at rest.
  const passphrase = process.env.PKI_PASSPHRASE;
  if (!passphrase) throw new Error('PKI_PASSPHRASE env var is not set');
  const existing = await prisma.pkiCertificate.findFirst({ where: { type: 'org-signing', status: 'ACTIVE' } });
  if (existing) {
    const p12 = decryptPrivateKey(existing.encryptedPrivateKey, passphrase); // stores the P12 bytes (base64) encrypted
    return { p12, passphrase, serialNumber: existing.serialNumber, commonName: existing.commonName };
  }
  const gen = generateSelfSignedP12(`${process.env.PKI_ORG_NAME ?? 'Gallium-10'} Signer`, passphrase);
  await prisma.pkiCertificate.create({
    data: {
      type: 'org-signing',
      commonName: gen.commonName,
      certificate: '', // not needed for org-signing path
      encryptedPrivateKey: encryptPrivateKey(gen.p12, passphrase),
      serialNumber: gen.serialNumber,
      validFrom: new Date(),
      validTo: new Date(Date.now() + 5 * 365 * 24 * 3600 * 1000),
      status: 'ACTIVE',
    },
  });
  return gen;
}

/** Extract serial + CN from a P12 (for audit/appearance). */
export function readP12Meta(p12: Buffer, passphrase: string): { serialNumber: string; commonName: string } {
  const parsed = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(p12.toString('binary')), passphrase);
  const certBags = parsed.getBags({ bagType: CERT_BAG })[CERT_BAG] ?? [];
  const cert = certBags[0]?.cert;
  if (!cert) throw new Error('SIGNING_P12: no certificate in bundle');
  const cn = cert.subject.getField('CN')?.value ?? 'Gallium-10 Signer';
  return { serialNumber: cert.serialNumber, commonName: cn };
}
```

> **Note on `crypto-util`:** the existing root-ca/intermediate-ca encrypt private keys with AES-256 via `crypto.createPrivateKey`. Reuse that exact helper. If it isn't already a shared module, extract the encrypt/decrypt pair currently in `pki/root-ca.ts` into `apps/web/src/server/reports/pki/crypto-util.ts` (`encryptPrivateKey(buf, pass): string` returns base64 ciphertext; `decryptPrivateKey(ct, pass): Buffer`) and import it from both. Read `pki/root-ca.ts` first and move the functions verbatim — do not invent a new scheme.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/pki/org-cert.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/reports/pki/org-cert.ts apps/web/src/server/reports/pki/org-cert.test.ts apps/web/src/server/reports/pki/crypto-util.ts
git commit -m "feat(reports): org signing cert resolver (env P12 + dev self-signed fallback)"
```

---

### Task 2: Sign with the org cert (refactor `signPdfReport`)

**Files:**
- Modify: `apps/web/src/server/reports/pki/signer.ts` (the `signPdfReport` function, currently lines 94-153)
- Test: `apps/web/src/server/reports/pki/signer.org.test.ts`

- [ ] **Step 1: Write the failing test** (signs a 1-page PDF with the dev cert and verifies a PKCS#7 ByteRange exists)

```typescript
// apps/web/src/server/reports/pki/signer.org.test.ts
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

vi.mock('@/server/prisma', () => ({ prisma: { signatureAuditLog: { create: vi.fn().mockResolvedValue({}) }, pkiCertificate: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) } } }));

import { signPdfReport } from './signer';

describe('signPdfReport (org cert)', () => {
  it('returns a signed PDF with a PKCS#7 ByteRange and a sha256 hash', async () => {
    process.env.PKI_PASSPHRASE = 'test-pass';
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const pdf = Buffer.from(await doc.save({ useObjectStreams: false }));
    const { signedPdf, hash } = await signPdfReport(pdf, { userId: 'u1', generatedReportId: 'r1', reason: 'Test' });
    expect(signedPdf.includes(Buffer.from('/ByteRange'))).toBe(true);
    expect(signedPdf.includes(Buffer.from('adbe.pkcs7.detached'))).toBe(true);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/pki/signer.org.test.ts`
Expected: FAIL — current `signPdfReport` requires a per-user `userCertificate` row (returns "No active certificate found").

- [ ] **Step 3: Modify `signPdfReport`** to use `resolveSigningCert()`

Replace the body of `signPdfReport` (signer.ts:94-153). Key changes: drop the `userCertificate.findFirst` + expiry/revocation-on-user-cert block; call `resolveSigningCert()`; use its `commonName`/`serialNumber` for the placeholder name + audit; build the `P12Signer` with the resolved P12 + passphrase. Keep the placeholder + `SignPdf().sign` + hash + `signatureAuditLog.create` exactly as today.

```typescript
import { resolveSigningCert } from './org-cert';
// ...
export async function signPdfReport(pdfBuffer: Buffer, options: SignOptions): Promise<SignResult> {
  const { userId, generatedReportId, reason = 'Report certification' } = options;
  const cert = await resolveSigningCert();

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const lastPage = pages[pages.length - 1];

  pdflibAddPlaceholder({
    pdfDoc, pdfPage: lastPage, reason,
    contactInfo: `userId:${userId}`,
    name: cert.commonName,
    location: process.env.PKI_ORG_NAME ?? 'Gallium-10',
    subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
    signatureLength: 8192,
  });

  const pdfWithPlaceholder = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
  const signer = new P12Signer(cert.p12, cert.passphrase);
  const signedPdf = await new SignPdf().sign(pdfWithPlaceholder, signer);
  const hash = crypto.createHash('sha256').update(signedPdf).digest('hex');

  await prisma.signatureAuditLog.create({
    data: { userId, generatedReportId, documentHash: hash, certificateSerial: cert.serialNumber, reason },
  });
  return { signedPdf, hash };
}
```

> Keep `P12Signer`, `SignOptions`, `SignResult` unchanged. Remove the now-unused `isCertificateRevoked` import only if nothing else uses it in the file.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/pki/signer.org.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm --filter @ga10/web typecheck
git add apps/web/src/server/reports/pki/signer.ts apps/web/src/server/reports/pki/signer.org.test.ts
git commit -m "feat(reports): signPdfReport signs with the org cert (resolveSigningCert)"
```

---

### Task 3: Embed the visual signature image (pdf-lib)

**Files:**
- Create: `apps/web/src/server/reports/signature/embed.ts`
- Test: `apps/web/src/server/reports/signature/embed.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// apps/web/src/server/reports/signature/embed.test.ts
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { embedSignatureImage } from './embed';

// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('embedSignatureImage', () => {
  it('returns a larger PDF with the image drawn on the target page', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const input = Buffer.from(await doc.save());
    const out = await embedSignatureImage(input, {
      imageDataUrl: PNG,
      area: { x: 0.1, y: 0.8, w: 0.3, h: 0.08, page: 2 },
    });
    expect(out.length).toBeGreaterThan(input.length);
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getPageCount()).toBe(2);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/signature/embed.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `embed.ts`**

```typescript
// apps/web/src/server/reports/signature/embed.ts
import { PDFDocument } from 'pdf-lib';

/** Field area as fractions (0..1) of the page box, top-left origin, 1-based page.
 *  Matches `toSignatureArea` from @ga10/shared. */
export interface SignatureArea { x: number; y: number; w: number; h: number; page: number }

export interface EmbedInput {
  /** PNG/JPEG data URL of the visual signature. */
  imageDataUrl: string;
  area: SignatureArea;
}

/** Draw the visual signature image onto the PDF at the field area. Returns new bytes.
 *  pdf-lib uses a bottom-left origin, so the top-left fractional Y is flipped. */
export async function embedSignatureImage(pdfBuffer: Buffer, input: EmbedInput): Promise<Buffer> {
  const doc = await PDFDocument.load(pdfBuffer);
  const pageIndex = Math.max(0, Math.min(doc.getPageCount() - 1, input.area.page - 1));
  const page = doc.getPage(pageIndex);
  const { width, height } = page.getSize();

  const [meta, b64] = input.imageDataUrl.split(',');
  const bytes = Buffer.from(b64 ?? '', 'base64');
  const img = meta?.includes('image/jpeg') ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);

  const w = input.area.w * width;
  const h = input.area.h * height;
  const x = input.area.x * width;
  const y = height - input.area.y * height - h; // flip top-left → bottom-left

  page.drawImage(img, { x, y, width: w, height: h });
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/signature/embed.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/reports/signature/embed.ts apps/web/src/server/reports/signature/embed.test.ts
git commit -m "feat(reports): embed visual signature image into PDF at field area"
```

---

### Task 4: Sign-report orchestrator + endpoint

**Files:**
- Create: `apps/web/src/server/reports/signature/sign-report.ts`
- Create: `apps/web/src/app/api/reports/signature/[generatedReportId]/sign/route.ts`
- Test: `apps/web/src/server/reports/signature/sign-report.test.ts`

> Read first: `apps/web/src/server/storage/storage.ts` (storage `get`/`put`/`presign`), the existing `GET /api/reports/signature/[generatedReportId]/route.ts` (status shape + key naming `reports/{id}.pdf`), and `apps/web/src/server/http/with-auth.ts` (auth wrapper + `claims`). Follow those patterns exactly.

- [ ] **Step 1: Write the failing test** (orchestrator: get unsigned → embed → sign → put → update)

```typescript
// apps/web/src/server/reports/signature/sign-report.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const store: Record<string, Buffer> = {};
vi.mock('@/server/storage/storage', () => ({
  storage: {
    get: vi.fn(async (k: string) => store[k]),
    put: vi.fn(async (k: string, b: Buffer) => { store[k] = b; return { key: k, etag: 'e' }; }),
    presign: vi.fn(async (k: string) => `https://minio/${k}`),
  },
}));
vi.mock('./embed', () => ({ embedSignatureImage: vi.fn(async (b: Buffer) => Buffer.concat([b, Buffer.from('IMG')])) }));
vi.mock('../pki/signer', () => ({ signPdfReport: vi.fn(async (b: Buffer) => ({ signedPdf: Buffer.concat([b, Buffer.from('SIG')]), hash: 'a'.repeat(64) })) }));
const upd = vi.fn().mockResolvedValue({});
vi.mock('@/server/prisma', () => ({ prisma: {
  generatedReport: { findFirst: vi.fn().mockResolvedValue({ id: 'r1', filePath: 'reports/r1.pdf', requestedBy: 'u1' }), update: vi.fn().mockResolvedValue({}) },
  reportSignature: { upsert: upd },
} }));

import { signReport } from './sign-report';

beforeEach(() => { store['reports/r1.pdf'] = Buffer.from('PDF'); });

describe('signReport', () => {
  it('embeds, signs, stores the signed PDF and records the signature', async () => {
    const res = await signReport({ generatedReportId: 'r1', userId: 'u1', imageDataUrl: 'data:image/png;base64,AA==', area: { x: 0, y: 0, w: 0.2, h: 0.05, page: 1 }, signerName: 'Ada' });
    expect(res.hash).toBe('a'.repeat(64));
    expect(store['reports/r1.pdf'].toString()).toContain('SIG');
    expect(upd).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/signature/sign-report.test.ts`
Expected: FAIL — `signReport` not defined.

- [ ] **Step 3: Implement `sign-report.ts`**

```typescript
// apps/web/src/server/reports/signature/sign-report.ts
import crypto from 'node:crypto';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';
import { embedSignatureImage, type SignatureArea } from './embed';
import { signPdfReport } from '../pki/signer';
import { streamToBuffer } from '@/server/storage/stream-to-buffer'; // see note

export interface SignReportInput {
  generatedReportId: string;
  userId: string;
  imageDataUrl: string;
  area: SignatureArea;
  signerName: string;
  reason?: string;
}

export interface SignReportResult { hash: string; downloadUrl: string }

export async function signReport(input: SignReportInput): Promise<SignReportResult> {
  const report = await prisma.generatedReport.findFirst({ where: { id: input.generatedReportId, softDelete: false } });
  if (!report || !report.filePath) throw new Error('report_not_found');
  if (report.requestedBy !== input.userId) throw new Error('forbidden');

  const unsigned = await streamToBuffer(await storage.get(report.filePath));
  const withImage = await embedSignatureImage(unsigned, { imageDataUrl: input.imageDataUrl, area: input.area });
  const { signedPdf, hash } = await signPdfReport(withImage, {
    userId: input.userId, generatedReportId: input.generatedReportId, reason: input.reason ?? `Firmado por ${input.signerName}`,
  });

  await storage.put(report.filePath, signedPdf, 'application/pdf');
  await prisma.generatedReport.update({ where: { id: report.id }, data: { hash, signedAt: new Date(), signerUserId: input.userId } });
  await prisma.reportSignature.upsert({
    where: { generatedReportId: report.id },
    update: { status: 'signed', provider: 'native', signedFilePath: report.filePath, signedHash: hash, signerUserId: input.userId, completedAt: new Date() },
    create: { generatedReportId: report.id, templateId: report.templateId, provider: 'native', status: 'signed', signedFilePath: report.filePath, signedHash: hash, signerUserId: input.userId, createdBy: input.userId },
  });

  const downloadUrl = await storage.presign(report.filePath, 'get', 300);
  return { hash, downloadUrl };
}
```

> **Note on `streamToBuffer`:** check `apps/web/src/server/storage` for an existing stream→Buffer helper (other report code reads stored PDFs). Reuse it; if none exists, add a 5-line `streamToBuffer(readable): Promise<Buffer>` there. **Also confirm `ReportSignature` has `signerUserId`** — Task 7 adds it.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/reports/signature/sign-report.test.ts`
Expected: PASS.

- [ ] **Step 5: Implement the endpoint**

```typescript
// apps/web/src/app/api/reports/signature/[generatedReportId]/sign/route.ts
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { signReport } from '@/server/reports/signature/sign-report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  imageDataUrl: z.string().startsWith('data:image/'),
  area: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), page: z.number().int().min(1) }),
  mode: z.enum(['draw', 'type']),
  signerName: z.string().min(1).max(200),
}).strict();

export const POST = withAuth<{ generatedReportId: string }>(async ({ req, params, claims }) => {
  const { generatedReportId } = await params;
  let body: z.infer<typeof schema>;
  try { body = schema.parse(await req.json()); } catch { return error(400, 'invalid_body'); }
  try {
    const res = await signReport({ generatedReportId, userId: claims.sub, imageDataUrl: body.imageDataUrl, area: body.area, signerName: body.signerName });
    return json(res);
  } catch (e) {
    const code = e instanceof Error ? e.message : 'sign_failed';
    if (code === 'forbidden') return error(403, 'forbidden');
    if (code === 'report_not_found') return error(404, 'report_not_found');
    return error(500, 'sign_failed', code);
  }
}, { csrf: true });
```

- [ ] **Step 6: Typecheck + commit**

```bash
pnpm --filter @ga10/web typecheck
git add apps/web/src/server/reports/signature/ apps/web/src/app/api/reports/signature/
git commit -m "feat(reports): native sign endpoint (embed + PKCS7 sign + store)"
```

---

## Phase 2 — Rename element, helpers, flag, migration

### Task 5: ElementType + palette rename

**Files:**
- Modify: `packages/shared/src/types/reports.ts` (ElementType union)
- Modify: `apps/web/src/components/reports/designer/elementConfig.ts`

- [ ] **Step 1:** In `reports.ts`, change `| 'docuseal-signature'` → `| 'signature-field'` (keep the explanatory comment, reworded to "native interactive signature field").
- [ ] **Step 2:** In `elementConfig.ts`, rename the entry: `type: 'signature-field'`, `label: 'Campo de firma'`, `icon: 'pi pi-pencil'` (or keep `pi-verified`), `defaultProps: { signerRole: '', required: true }`.
- [ ] **Step 3:** Typecheck — expect errors at every `'docuseal-signature'` usage (ElementRenderer, PropertiesPanel, canvas-elements, report-generate.job). These are fixed in Tasks 6, 8, 13. Run `pnpm --filter @ga10/web typecheck` and note the list.
- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/types/reports.ts apps/web/src/components/reports/designer/elementConfig.ts
git commit -m "refactor(reports): rename docuseal-signature element type to signature-field"
```

### Task 6: Rename shared helpers

**Files:**
- Modify: `packages/shared/src/reports/canvas-elements.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/reports/canvas-elements.test.ts` (exists — update names)

- [ ] **Step 1:** In `canvas-elements.ts` rename: `DOCUSEAL_SIGNATURE` const → `SIGNATURE_FIELD = 'signature-field'`; `hasDocusealSignature` → `hasSignatureField`; `findDocusealSignaturePlacement` → `findSignatureField`; `toDocusealArea` → `toSignatureArea`; types `DocusealSignaturePlacement` → `SignatureFieldPlacement`, `DocusealArea` → `SignatureArea`. Logic unchanged.
- [ ] **Step 2:** Update `packages/shared/src/index.ts` exports to the new names (+ types).
- [ ] **Step 3:** Update `canvas-elements.test.ts` to the new names; run `pnpm --filter @ga10/shared exec vitest run src/reports/canvas-elements.test.ts` → PASS.
- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/reports/canvas-elements.ts packages/shared/src/index.ts packages/shared/src/reports/canvas-elements.test.ts
git commit -m "refactor(reports): rename signature placement helpers (findSignatureField/toSignatureArea/hasSignatureField)"
```

### Task 7: Schema migration (flag + ReportSignature)

**Files:**
- Modify: `apps/web/prisma/schema.prisma`
- Create: `apps/web/prisma/migrations/<timestamp>_native_signature/migration.sql`

- [ ] **Step 1:** In `schema.prisma`, on `ReportTemplate` add `requiresInteractiveSignature Boolean @default(false) @map("requires_interactive_signature")` (keep the old `requiresDocusealSignature` column for back-compat). On `ReportSignature`: change `provider` default to `'native'`; add `signerUserId String? @map("signer_user_id")`; make DocuSeal-only columns nullable if not already (`submissionId String? @unique?` → keep unique but nullable; `submitterEmail/submitterName/signUrl` nullable).
- [ ] **Step 2:** Write the additive migration SQL:

```sql
ALTER TABLE "report_template_v2" ADD COLUMN "requires_interactive_signature" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "report_signature" ADD COLUMN "signer_user_id" VARCHAR(50);
ALTER TABLE "report_signature" ALTER COLUMN "submitter_email" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "submitter_name" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "sign_url" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "submission_id" DROP NOT NULL;
ALTER TABLE "report_signature" ALTER COLUMN "provider" SET DEFAULT 'native';
```

- [ ] **Step 3:** Apply in dev + regenerate client (stop dev server if the prisma client DLL is locked on Windows):

Run: `$env:DATABASE_URL="postgresql://ga10:ga10dev@localhost:5433/ga10?schema=public"; pnpm --filter @ga10/web exec prisma db push`
Expected: "Your database is now in sync".

- [ ] **Step 4: Commit**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations/
git commit -m "feat(reports): schema for native signature (requires_interactive_signature + ReportSignature provider/signer)"
```

### Task 8: Designer wiring for the renamed element

**Files:**
- Modify: `apps/web/src/components/reports/designer/elements/ElementRenderer.tsx`
- Modify: `apps/web/src/components/reports/designer/properties/PropertiesPanel.tsx`
- Modify: `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx`
- (Check) the designer reducer that enforces "one per template" (`useReportCanvas`/canvas reducer)

- [ ] **Step 1:** Replace `case 'docuseal-signature'` in `ElementRenderer.tsx` with `case 'signature-field'` rendering `SignatureFieldElement` (Task 9 creates it; for now render the existing placeholder visual under the new type). Replace its `PropertiesPanel` section (`case 'docuseal-signature'`) with `case 'signature-field'` (same controls: signerRole, required).
- [ ] **Step 2:** In `designer/[id]/page.tsx`, the `saveCanvas` server action: replace `requiresDocusealSignature: hasDocusealSignature(state)` with `requiresInteractiveSignature: hasSignatureField(state)` (import the renamed helper). Replace `hasDocusealSignature` import.
- [ ] **Step 3:** Update the reducer/guard that blocks adding a second signature (search `hasDocusealSignature` / `docuseal-signature` in `apps/web/src`) to the new names.
- [ ] **Step 4:** `pnpm --filter @ga10/web typecheck` → 0 errors related to the rename (DocuSeal worker branch handled in Task 13).
- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/designer apps/web/src/app/(dashboard)/reports/designer
git commit -m "refactor(reports): wire designer to signature-field + requiresInteractiveSignature"
```

---

## Phase 3 — Inline signing UI

> Add dependency: `pnpm --filter @ga10/web add signature_pad`. `pdfjs-dist` is already installed. Add i18n keys for all visible strings (Task 11) and run `pnpm --filter @ga10/web i18n:sync`, then translate the 7 langs.

### Task 9: SignaturePadCanvas (draw)

**Files:**
- Create: `apps/web/src/components/reports/signature/SignaturePadCanvas.tsx`

- [ ] **Step 1:** Implement a client component wrapping `signature_pad` over a `<canvas>` (pencil/mouse/touch). Expose `onChange(dataUrl: string)` emitting `canvas.toDataURL('image/png')` on stroke end, a "Limpiar" button (`signaturePad.clear()`), and resize handling (HiDPI scale). Props: `width`, `height`, `onChange`.

```tsx
'use client';
import { useEffect, useRef } from 'react';
import SignaturePad from 'signature_pad';

export function SignaturePadCanvas({ width = 360, height = 120, onChange }: { width?: number; height?: number; onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = width * ratio; canvas.height = height * ratio;
    canvas.getContext('2d')?.scale(ratio, ratio);
    const pad = new SignaturePad(canvas, { penColor: '#111827' });
    pad.addEventListener('endStroke', () => onChange(pad.toDataURL('image/png')));
    padRef.current = pad;
    return () => pad.off();
  }, [width, height, onChange]);
  return (
    <div>
      <canvas ref={canvasRef} style={{ width, height, border: '1px solid var(--color-border)', borderRadius: 6, touchAction: 'none' }} />
      <button type="button" onClick={() => { padRef.current?.clear(); onChange(''); }}>Limpiar</button>
    </div>
  );
}
```

- [ ] **Step 2:** Typecheck + commit.

```bash
git add apps/web/src/components/reports/signature/SignaturePadCanvas.tsx
git commit -m "feat(reports): SignaturePadCanvas (draw signature)"
```

### Task 10: TypedSignature (cursive)

**Files:**
- Create: `apps/web/src/components/reports/signature/TypedSignature.tsx`

- [ ] **Step 1:** Input for the name; render it to an offscreen canvas in a cursive font (e.g. CSS `font-family: 'Brush Script MT', 'Segoe Script', cursive` — also load a bundled cursive webfont for determinism, e.g. "Dancing Script" via `next/font/google`), then `onChange(canvas.toDataURL('image/png'))` whenever the name changes.

```tsx
'use client';
import { useEffect, useRef, useState } from 'react';

export function TypedSignature({ defaultName = '', onChange }: { defaultName?: string; onChange: (dataUrl: string) => void }) {
  const [name, setName] = useState(defaultName);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    canvas.width = 360; canvas.height = 120;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111827'; ctx.font = "48px 'Dancing Script', cursive"; ctx.textBaseline = 'middle';
    ctx.fillText(name || '', 12, 60);
    onChange(name ? canvas.toDataURL('image/png') : '');
  }, [name, onChange]);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
      <canvas ref={canvasRef} style={{ width: 360, height: 120, border: '1px solid var(--color-border)', borderRadius: 6 }} />
    </div>
  );
}
```

- [ ] **Step 2:** Commit.

```bash
git add apps/web/src/components/reports/signature/TypedSignature.tsx
git commit -m "feat(reports): TypedSignature (cursive typed signature)"
```

### Task 11: InlineSignPanel (pdf.js viewer + overlay + submit)

**Files:**
- Create: `apps/web/src/components/reports/signature/InlineSignPanel.tsx`
- Modify: `apps/web/messages/en.json` (+ i18n:sync)

- [ ] **Step 1:** Implement the panel: fetch the unsigned PDF download URL (`GET /api/reports/download/{generatedReportId}` then fetch bytes, or `GET /api/reports/signature/{id}` for status+url), render the page that contains the field with `pdfjs-dist` into a `<canvas>`, draw the field rectangle overlay using the `SignatureArea` (from the template's placed element — passed in as a prop computed via `toSignatureArea`), show tabs **Dibujar** (`SignaturePadCanvas`) / **Escribir** (`TypedSignature`), and a **Firmar** button that POSTs to `/api/reports/signature/{id}/sign` with `{ imageDataUrl, area, mode, signerName }`, then surfaces the returned `downloadUrl`. All strings via `useTranslations('reports.signature')`.

> pdf.js worker: import `pdfjs-dist` and set `GlobalWorkerOptions.workerSrc` to the bundled worker (`pdfjs-dist/build/pdf.worker.min.mjs` via `new URL(..., import.meta.url)`), matching how Next bundles workers. Render at `scale` so the field rectangle (fractions × rendered size) lines up.

- [ ] **Step 2:** Add i18n keys under `reports.signature` (`title`, `tabDraw`, `tabType`, `sign`, `signing`, `signed`, `download`, `error`, `signerNameLabel`) to `en.json`; run `pnpm --filter @ga10/web i18n:sync`; translate the 7 langs (replace `[TODO]`).
- [ ] **Step 3:** Typecheck + commit.

```bash
git add apps/web/src/components/reports/signature/InlineSignPanel.tsx apps/web/messages/
git commit -m "feat(reports): InlineSignPanel — pdf.js viewer + in-place signing"
```

### Task 12: Wire generation → inline sign

**Files:**
- Modify: `apps/web/src/components/reports/viewer/ReportButton.tsx`
- (Maybe) `apps/web/src/hooks/use-report.ts`

- [ ] **Step 1:** In `ReportButton`, replace the DocuSeal signature gate: after generation completes, if the report requires interactive signature (status `pending` from `GET /api/reports/signature/{id}`, or the template flag), open **`InlineSignPanel`** instead of `DocusealSignatureModal`. Pass `generatedReportId` + the `SignatureArea` (compute via `toSignatureArea(findSignatureField(canvas))` from the template canvas, or have the status endpoint return the area — simplest: add `area` to the `GET /api/reports/signature/{id}` response).
- [ ] **Step 2:** Remove the `DocusealSignatureModal` import/usage from `ReportButton` (the file is deleted in Task 13).
- [ ] **Step 3:** Typecheck + manual smoke (designer → add field → publish → generate → InlineSignPanel opens). Commit.

```bash
git add apps/web/src/components/reports/viewer/ReportButton.tsx apps/web/src/hooks/use-report.ts
git commit -m "feat(reports): open InlineSignPanel after generating a report that needs a signature"
```

---

## Phase 4 — Remove DocuSeal

### Task 13: Delete DocuSeal code, deps, env, worker branch

**Files:** see Delete list above + `apps/worker/src/jobs/report-generate.job.ts`, `apps/worker/package.json`.

- [ ] **Step 1:** In `apps/worker/src/jobs/report-generate.job.ts`, remove the `if (eff.requiresDocusealSignature && extension === 'pdf') { … createSignatureForReport … }` block and its import. (Leave the PKI `requiresSignature` auto-sign branch intact.)
- [ ] **Step 2:** Delete directories/files:

```bash
git rm -r apps/worker/src/jobs/docuseal apps/web/src/server/reports/docuseal apps/web/src/app/api/reports/docuseal apps/web/src/components/reports/docuseal
```

- [ ] **Step 3:** Remove `@docuseal/api` from `apps/worker/package.json`; run `pnpm install`. Remove `DOCUSEAL_API_KEY`/`DOCUSEAL_URL`/`DOCUSEAL_WEBHOOK_SECRET` from `apps/web/src/server/env.ts` (and worker env) + `.env.example`.
- [ ] **Step 4:** Grep for leftovers: `rg -i docuseal apps packages` → only renamed-history references should remain; fix any compile refs. Run `pnpm --filter @ga10/web typecheck` and `pnpm --filter @ga10/worker typecheck` → 0 errors.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore(reports): remove DocuSeal integration (code, dep, env, worker branch)"
```

---

## Phase 5 — Verify, test, document

### Task 14: E2E + verification + docs

**Files:**
- Create: `apps/web/e2e/reports-native-signature.spec.ts`
- Modify: `docs/reports/DEMO.md` (signature section) — only if present locally (it is untracked; update if desired).

- [ ] **Step 1:** Playwright spec (route-mocked, following the existing reports e2e pattern): designer adds a `signature-field` → generate → `InlineSignPanel` appears → draw → **Firmar** → mocked `/sign` returns `{ hash, downloadUrl }` → download button shows. Run: `pnpm --filter @ga10/web exec playwright test e2e/reports-native-signature.spec.ts`.
- [ ] **Step 2:** Manual verification checklist (document in the spec/PR): generate a real signed PDF in dev → open in Adobe Acrobat/Edge → signature panel shows a valid signature, "identity unknown/not trusted" (expected), document-not-modified OK → `/verify/{hash}` returns signer info.
- [ ] **Step 3:** Full typecheck both apps + run the new unit suites:

```bash
pnpm --filter @ga10/web typecheck; pnpm --filter @ga10/worker typecheck
pnpm --filter @ga10/web exec vitest run src/server/reports/signature src/server/reports/pki
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/e2e/reports-native-signature.spec.ts
git commit -m "test(reports): e2e for native inline signature flow"
```

---

## Self-review notes (coverage vs spec)

- §3/§6 reuse (signer, storage, verify, audit): Tasks 2, 4 reuse `signPdfReport`, `storage`, `SignatureAuditLog`; `/verify` unchanged. ✓
- §4 flow (generate → inline sign in place → embed → PKCS#7 → store): Tasks 3, 4, 11, 12. ✓
- §5 rename: Tasks 5, 6, 8. ✓
- §6 components: Tasks 9–12. ✓
- §7 data model: Task 7. ✓
- §8 cert strategy (org P12, dev self-signed, no AATL): Tasks 1, 2. ✓
- §9 remove DocuSeal: Task 13. ✓
- §10 scope (subscriptions/broadcasting skip interactive): no interactive trigger added to those paths — they keep using `requiresSignature` auto-sign; documented in Task 14 notes. ✓
- §11 perf (sync web route, client renders PDF): Tasks 4, 11. ✓
- §13 verification: Task 14. ✓
- §15 testing: tests in every backend task + Task 14 e2e. ✓

**Open dependency to confirm during execution:** the exact `storage` stream→Buffer helper name and the `GET /api/reports/signature/[id]` response shape (Tasks 4, 11) — read those files first, reuse, don't invent.
