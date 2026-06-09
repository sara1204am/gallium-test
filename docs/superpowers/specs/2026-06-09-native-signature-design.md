# Firma digital nativa — reemplazo de DocuSeal

**Fecha:** 2026-06-09
**Estado:** Diseño aprobado (pendiente de revisión del spec → plan de implementación)
**Rama:** feat/reports-development

---

## 1. Objetivo

Reemplazar la integración con **DocuSeal** por un flujo de firma digital **100% autohospedado** dentro de Gallium. El usuario firma de forma **interactiva e inline** (sin ventana externa) sobre el PDF generado, y el sistema produce un PDF **criptográficamente firmado (PKCS#7 / PAdES, SHA-256)** verificable por Adobe Acrobat y navegadores, almacenado en MinIO/S3.

**Reencuadre clave:** la capa criptográfica **ya existe y funciona** en `apps/web/src/server/reports/pki/` (firma P12/PFX → PKCS#7 detached → SHA-256 → PAdES vía `@signpdf/signpdf` + `node-forge` + `pdf-lib`, cadena de CA, revocación, audit log, verificación pública, MinIO). Lo que DocuSeal aportaba y el firmador nativo **no** tiene es la **experiencia interactiva de firma**. Por eso este proyecto **reutiliza el firmador PKI** y construye solo: (a) la UI interactiva de firma inline, (b) el incrustado de la firma visual, (c) el activado/bootstrap del PKI, y (d) la remoción de DocuSeal.

> Nota: el PKI "se tiene pero no se usó" en la práctica → parte del trabajo es **activarlo** (inicializar CA, emitir cert por usuario, cablear el flujo).

---

## 2. Decisiones tomadas (alcance v1)

| Punto | Decisión |
|---|---|
| Quién firma | El **usuario actual**, en sesión, **síncrono e inline**. Sin email ni firmante externo. |
| Dónde firma | Sobre el **PDF generado renderizado en el navegador** (pdf.js), en la **posición del campo**. |
| Criptografía | **Reutiliza** el firmador PKI existente (`signPdfReport`). |
| Async/colas | **No** en v1 (endpoint web síncrono). Worker/cola = fase futura. |
| Nº de firmantes | **Uno por plantilla** en v1. Multi-firmante = futuro. |
| Firmante externo (email) | **Fuera de alcance** v1 (futuro). |

---

## 3. Contexto: qué existe hoy (reutilizable)

- **Firmador PAdES** — `apps/web/src/server/reports/pki/signer.ts`: `P12Signer` + `signPdfReport(pdfBuffer, { userId, generatedReportId, reason })` → `{ signedPdf, hash }`. Usa `@signpdf/signpdf` v3.3.0, `@signpdf/placeholder-pdf-lib`, `node-forge` v1.4.0, `pdf-lib` v1.17.1. SHA-256, `SUBFILTER_ADOBE_PKCS7_DETACHED`, valida vigencia + revocación, registra `SignatureAuditLog`.
- **Certificados** — `pki/root-ca.ts`, `pki/intermediate-ca.ts`, `pki/certificate.ts` (`issueUserCertificate`), `pki/revocation.ts`. Claves privadas cifradas en DB con AES-256 (passphrase `PKI_PASSPHRASE`). Modelos: `PkiCertificate`, `UserCertificate`, `RevokedCertificate`, `SignatureAuditLog`.
- **Endpoint interno de firma** — `apps/web/src/app/api/reports/internal/sign/route.ts` (auth `x-internal-secret`).
- **Verificación** — `pki/verifier.ts` + `apps/web/src/app/api/reports/verify/[hash]` + página `/verify/[hash]`. `verifyMode` (`preview`|`confirm`) por plantilla.
- **Admin PKI** — `/reports/admin/pki` (init CA, emitir/revocar cert, audit).
- **Coordenadas del campo** — `packages/shared/src/reports/canvas-elements.ts`: `findDocusealSignaturePlacement(canvas)` + `toDocusealArea(placement)` (devuelven página + fracciones x/y/w/h). Reutilizables (renombrar).
- **Storage** — `apps/web/src/server/storage/storage.ts` (`put/get/presign`, MinIO, AWS SDK v3). Claves `reports/{id}.pdf`.
- **PDF en cliente** — `pdfjs-dist` v6 ya instalado (hoy sin componente visor → se crea).
- **Generación de PDF** — frontend `@react-pdf` (síncrono) o backend Puppeteer (worker). El motor backend ya firma con `requiresSignature`.

---

## 4. Arquitectura del flujo (on-demand, usuario presente)

```
Designer: agrega "Campo de firma" (signature-field) → posición en la plantilla
                         │ publicar
                         ▼
ReportButton → POST /api/reports/generate  →  PDF SIN firmar (guardado en MinIO)
                         │  (tiene campo de firma → status ReportSignature='pending')
                         ▼
InlineSignPanel (en vez de modal DocuSeal):
   - pdf.js renderiza el PDF en la página del campo
   - overlay del recuadro en las coords del campo (findSignatureField/toSignatureArea)
   - usuario firma ahí: Dibujar | Escribir | Aprobar
                         │  envía imagen de firma (PNG dataURL) + metadata
                         ▼
POST /api/reports/signature/[generatedReportId]/sign
   1. carga el PDF sin firmar desde storage
   2. incrusta la imagen de firma en las coords del campo (pdf-lib)  ← signature-embed.ts (NUEVO)
   3. firma PKCS#7/PAdES SHA-256                                     ← signPdfReport() (REUSO)
   4. guarda PDF firmado en MinIO, SignatureAuditLog, ReportSignature='signed'
                         ▼
Usuario descarga/ve el firmado · QR → /verify/[hash]  (sin cambios)
```

El **cliente** renderiza el PDF (cumple "minimizar render en backend"); el **backend** solo incrusta + firma sobre un PDF ya generado.

---

## 5. Renombrado (quitar "DocuSeal")

- Tipo de elemento `'docuseal-signature'` → **`'signature-field'`** (UI: "Campo de firma"). El elemento estático `'signature'` (decorativo) **no cambia**.
- `elementConfig.ts`: entrada de paleta renombrada; `defaultProps: { signerRole: '', required: true }`.
- Helpers compartidos: `findDocusealSignaturePlacement` → **`findSignatureField`**, `toDocusealArea` → **`toSignatureArea`** (misma lógica de coords).
- Derivación del flag: `hasDocusealSignature(canvas)` → **`hasSignatureField(canvas)`** (un solo campo por plantilla; se sigue derivando al guardar).
- `requiresDocusealSignature` (columna `report_template_v2`) → se reutiliza/renombra a **`requiresInteractiveSignature`** (migración aditiva; ver §7).
- Restricción existente "solo una firma por plantilla" se mantiene.

---

## 6. Componentes

### Frontend — `apps/web/src/components/reports/signature/`
- **`SignatureFieldElement.tsx`** — render del elemento en el canvas del designer (recuadro con etiqueta de rol). Reemplaza el render del `docuseal-signature`.
- **`InlineSignPanel.tsx`** — panel de firma inline: visor pdf.js + overlay del campo + tabs de captura. **Reemplaza `DocusealSignatureModal`.**
- **`SignaturePadCanvas.tsx`** — dibujar a mano (canvas; lib `signature_pad` o canvas propio).
- **`TypedSignature.tsx`** — escribir el nombre y renderizarlo con fuente tipo firma.
- **`ApproveOnly.tsx`** — aprobar sin manuscrita (genera apariencia con nombre + fecha).
- Integración: `ReportButton`/`useReport` — al terminar la generación, si el reporte requiere firma interactiva, abre el `InlineSignPanel` (en lugar de la lógica de DocuSeal actual).

### Backend
- **REUSO**: `pki/signer.ts` (`signPdfReport`), `pki/certificate.ts` (`issueUserCertificate`/`getActiveUserCertificate`), `storage`, `verifier`, `SignatureAuditLog`.
- **NUEVO** `apps/web/src/server/reports/signature/signature-embed.ts` — `embedSignatureImage(pdfBuffer, { area, imagePng, caption })` → PDF con la imagen incrustada en las coords del campo (pdf-lib).
- **NUEVO** servicio de certificados con dos fuentes (§8) — `resolveSigningCert(userId)` que devuelve el P12 a usar (per-user dev vs org AATL prod).

### Endpoints / API routes
- **NUEVO** `POST /api/reports/signature/[generatedReportId]/sign` — body `{ imagePng: dataURL, mode: 'draw'|'type'|'approve', signerName, signedAt }`. Valida que el caller sea el dueño del reporte; incrusta + firma + guarda; devuelve `{ hash, downloadUrl }`. Síncrono.
- **REUSO** `GET /api/reports/signature/[generatedReportId]` — estado (`pending`/`signed`) + URL de descarga (presignada). (Se mantiene; se simplifica para `provider='native'`.)
- **REUSO** `GET /api/reports/verify/[hash]` y `/verify/[hash]` — sin cambios.

---

## 7. Modelo de datos y migración

- `ReportSignature`: `provider` default → **`'native'`**. Campos DocuSeal (`submissionId`, `submitterEmail`, `submitterName`, `signUrl`, `submissionLog`, `auditLogPath`) → **nullable / dejan de usarse** (migración aditiva, no se borran columnas para no romper datos previos). Se conservan/usan: `generatedReportId`, `templateId`, `status` (`pending`→`signed`), `signedFilePath`, `signedHash`, `createdBy`, `completedAt`; se añade/usa **`signerUserId`** para el firmante.
- `report_template_v2.requires_docuseal_signature` → mantener la columna y **añadir** `requires_interactive_signature` (boolean, default false); derivada de `hasSignatureField` al guardar. (No se borra la vieja para compatibilidad; se deja de leer.)
- Migración Prisma aditiva (mismo patrón del repo: `db push` en dev + archivo de migración para prod). Sin pérdida de datos.
- Estados eliminados del flujo: `declined`, `expired` (eran de DocuSeal).

---

## 8. Estrategia de certificados (compatibilidad Adobe)

- **Desarrollo**: CA interna existente (`root-ca` + `intermediate-ca`, auto-inicializadas la primera vez) → **cert por usuario** autoemitido (`issueUserCertificate` on-demand si el usuario no tiene uno activo). Adobe muestra firma **válida** pero "Identidad no verificada" (esperado y aceptado por el spec).
- **Producción (AATL)**: cargar un **P12 de organización** desde secreto seguro — env `SIGNING_P12_BASE64` + `SIGNING_P12_PASSPHRASE` (o ruta a archivo en un secret store). El firmador usa ese certificado; la **apariencia visual** muestra el nombre de la persona + razón + fecha. La clave privada **nunca** llega al cliente.
- `resolveSigningCert(userId)` decide la fuente según config/env: si hay `SIGNING_P12_*` → cert de organización; si no → cert per-user de la CA interna.
- **Bootstrap del PKI** ("se tiene pero no se usó"): en dev, auto-init de CA en el primer uso; en prod, documentar import del AATL en `/reports/admin/pki` o por env. `PKI_PASSPHRASE` ya existe.

---

## 9. Qué se elimina (DocuSeal)

- `apps/worker/src/jobs/docuseal/**` (client.ts, submit.ts, tests).
- `apps/web/src/server/reports/docuseal/**` (service.ts, webhook-verify.ts, types.ts).
- Ruta `apps/web/src/app/api/reports/docuseal/webhook/**`.
- `apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`.
- Dependencia `@docuseal/api` (apps/worker).
- Env `DOCUSEAL_API_KEY`, `DOCUSEAL_URL`, `DOCUSEAL_WEBHOOK_SECRET`.
- Llamada a `createSignatureForReport` en `report-generate.job.ts` (rama `requiresDocusealSignature`).

---

## 10. Límite de alcance (suscripciones / broadcasting)

La firma **interactiva** exige un usuario presente → aplica a **generación on-demand**. En **suscripciones/broadcasting** (sin usuario) un template con campo de firma **no** se firma interactivamente en v1: esos flujos **omiten** la firma interactiva (o usan `requiresSignature` automático = firma PKI sin visual, ya existente). Se documenta explícitamente. "Firmante designado por email" y "el creador firma antes del fan-out" quedan como **fases futuras**.

---

## 11. Rendimiento y escalabilidad

- v1: firma **síncrona** en endpoint web. Es barata (incrustar imagen + PKCS#7 sobre un PDF ya generado, sin re-render). El render del PDF lo hace el cliente (pdf.js).
- Futuro: mover incrustado+firma a un **job del worker** (BullMQ/Redis) si hay carga alta; la interfaz del endpoint (`/sign`) no cambia (devolvería `jobId` + poll, como el resto del módulo).

---

## 12. Seguridad

- Clave privada/P12 **solo en el servidor** (cifrada en DB o en secret store); nunca expuesta al cliente.
- El endpoint `/sign` valida ownership (el firmante es quien generó el reporte / usuario autorizado) y CSRF (patrón del módulo).
- La imagen de firma se valida (tamaño/MIME) antes de incrustar.
- Reuso de `SignatureAuditLog` (usuario, cert serial, hash, razón, timestamp) → trazabilidad.
- Verificación pública por hash inguessable (`/verify`), con `verifyMode` para no exponer el documento si es `confirm`.

---

## 13. Verificación (cómo se comprueba)

- Adobe Acrobat: abre el PDF firmado → panel de firmas muestra firma válida (dev: "Identidad no verificada"; prod AATL: confiable).
- `/verify/[hash]`: estado + datos del firmante (reuso de `verifier.ts`).
- Programático: `pdf-lib`/`@signpdf/utils` confirman ByteRange + PKCS#7 presente; `verifyDocumentByHash` valida cadena + no-revocado.

---

## 14. Setup de desarrollo local

- Servicios: web `:3650` + worker `:4400` + MinIO + Postgres + Redis (ya en Docker).
- `PKI_PASSPHRASE` en `.env` (existe). Auto-init de CA en el primer uso (o `/reports/admin/pki` → Init).
- Sin `DOCUSEAL_*` ni instancia DocuSeal.
- Para probar AATL en local: opcional `SIGNING_P12_BASE64`/`SIGNING_P12_PASSPHRASE`.

---

## 15. Testing

- **Unit**: `signature-embed` (coords correctas a partir de `toSignatureArea`); `resolveSigningCert` (elige fuente por env).
- **Integración**: `POST /sign` → el PDF resultante pasa `verifyDocumentByHash` y tiene PKCS#7/ByteRange válido; `SignatureAuditLog` registrado.
- **E2E (Playwright, rutas mockeadas)**: designer agrega campo → generar → `InlineSignPanel` (dibujar) → firmar → descargar → `/verify` ok.
- Reuso de los tests existentes del signer/verifier.

---

## 16. Fases de implementación

1. **Backend de firma nativa**: `signature-embed.ts` + endpoint `/sign` + `resolveSigningCert` + bootstrap CA. (Reusa `signPdfReport`.)
2. **Renombrado del elemento** + helpers (`signature-field`, `findSignatureField`, `hasSignatureField`) + migración aditiva del modelo.
3. **UI inline**: `InlineSignPanel` + `SignaturePadCanvas`/`TypedSignature`/`ApproveOnly`; integración con `ReportButton`/`useReport`.
4. **Remover DocuSeal** (código, dep, env, rama en el worker).
5. **Verificación E2E + docs** (incluye nota de límite suscripciones/broadcasting).

---

## 17. Puntos abiertos (no bloquean v1)

- Firmante externo por email / multi-firmante / orden de firmas → fase futura.
- Firma en suscripciones/broadcasting (creador firma antes del fan-out) → fase futura.
- Sello de tiempo (TSA / RFC 3161) para PAdES-T → futuro (hoy `signingTime` local).
- Mover firma al worker bajo carga → futuro.
