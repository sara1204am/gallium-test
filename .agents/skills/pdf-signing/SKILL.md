---
name: pdf-signing
description: PDF generation + digital signature in apps/web and apps/worker. Use when building a PDF template (@react-pdf/renderer), adding a barcode (jsbarcode), or signing a PDF with @signpdf/signpdf + a PKCS#12 keystore. Covers server-side signing in a worker job, the placeholder flow for in-app signing, and PAdES basics.
license: MIT
metadata:
  author: react-pdf + signpdf
  version: "1.0"
---

# PDF: render + sign

The project uses `@react-pdf/renderer@4.1` to **generate** PDFs, `@signpdf/signpdf@3.3` to **sign** them, and `jsbarcode@3.12` for barcodes.

## When to Use

- Build a new document template (contract, receipt, ID card).
- Add a barcode/QR to an existing template.
- Sign a generated PDF with a P12 keystore.
- Verify a signed PDF.

## Render a PDF (server, no headless browser)

```tsx
// apps/worker/src/templates/receipt.tsx
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer'

const styles = StyleSheet.create({ page: { padding: 24, fontSize: 12 } })

export function ReceiptPdf({ number, amount, items }: { number: string; amount: number; items: string[] }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text>Receipt #{number}</Text>
        <View>{items.map((i) => <Text key={i}>{i}</Text>)}</View>
        <Text>Total: €{amount.toFixed(2)}</Text>
      </Page>
    </Document>
  )
}
```

Render to a buffer in a worker job:

```ts
import { renderToBuffer } from '@react-pdf/renderer'
import { ReceiptPdf } from '@/templates/receipt'

const buffer = await renderToBuffer(<ReceiptPdf number="R-001" amount={42.5} items={['Service A']} />)
```

Upload to MinIO:

```ts
await s3.send(new PutObjectCommand({ Bucket: 'documents', Key: `receipts/${number}.pdf`, Body: buffer, ContentType: 'application/pdf' }))
```

## Add a Barcode

```ts
import JsBarcode from 'jsbarcode'
import { createCanvas } from 'canvas' // or @napi-rs/canvas (project uses this)

const canvas = createCanvas(200, 60)
JsBarcode(canvas, 'R-001', { format: 'CODE128' })
const png = canvas.toBuffer('image/png')
```

In `@react-pdf/renderer`, embed via `<Image source={png} />` (data URI or buffer).

## Sign a PDF (PAdES)

```ts
import signer from '@signpdf/signpdf'
import { P12Signer } from '@signpdf/signer-p12'
import { plainAddPlaceholder } from '@signpdf/placeholder-pdf-lib'
import { PDFDocument } from 'pdf-lib'
import fs from 'node:fs/promises'

export async function signPdf(inputPath: string, p12Path: string, password: string) {
  const pdfBytes = await fs.readFile(inputPath)
  // 1) Add the signature placeholder
  const pdfDoc = await PDFDocument.load(pdfBytes)
  const placeholder = plainAddPlaceholder({
    pdf: pdfDoc,
    pdfBuffer: Buffer.from(pdfBytes),
    reason: 'Approval',
    contactInfo: 'ops@example.com',
    name: 'Gallium',
    location: 'Madrid',
  })
  const placeholderBytes = await pdfDoc.save()

  // 2) Sign with the PKCS#12 keystore
  const p12Buffer = await fs.readFile(p12Path)
  const signerInstance = new P12Signer(p12Buffer, { passphrase: password })
  const signed = await signer.sign(placeholderBytes, signerInstance)

  return signed
}
```

## Verify (optional)

```ts
import { verifyPDF } from '@signpdf/verify'

const result = await verifyPDF(signedBuffer)
if (!result.signatureMeta) throw new Error('No signature found')
```

## Anti-Patterns

1. **Rendering PDF in the browser** — `@react-pdf/renderer` works in both, but the server is preferred for security (keystore isolation).
2. **Storing the P12 passphrase in env** — use KMS / secrets manager. The project's `.env` is fine for dev only.
3. **Mixing `pdf-lib` and `@react-pdf/renderer`** — they coexist, but only use one for the page content.
4. **Signing without a visible signature field** — PAdES still works, but PAdES-B-B (visible) is more user-trustable.
5. **Forgetting `removeOnComplete`** for the signing job — signed docs are sensitive; don't keep retries in Redis.

## Reference

- https://react-pdf.org
- https://github.com/vbuch/node-signpdf
- Project: `apps/worker/src/templates/`, `apps/worker/src/jobs/sign-pdf.job.ts`
