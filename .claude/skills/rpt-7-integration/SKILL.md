---
description: "[RPT-EPIC] Integración aditiva con beneficiarios: 3 reportes de ejemplo seeded, queries whitelisted con row-level security, ReportButton en páginas existentes, verificador QR público. Lee .claude/reports-epic/phase-7-integration.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-7-integration — Integración Beneficiarios + Verificación QR

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-7-integration.md`

## Inputs

- Todas las fases anteriores completadas.

## Steps

1. **Queries whitelisted de beneficiarios**:
   - `apps/web/src/server/reports/queries/beneficiary-detail.ts`
     — usa `resolveOfficeScope` para row-level security (patrón del repo existente)
   - `apps/web/src/server/reports/queries/beneficiary-list.ts`
     — filtros por `officeId` dentro del scope del usuario
   - Registrar en `queries/index.ts`:
     ```typescript
     'beneficiary-detail': beneficiaryDetail,
     'beneficiary-list': beneficiaryList,
     ```

2. **Seed de 3 plantillas de ejemplo** en `apps/web/prisma/seed.ts`:
   - `ficha-beneficiario` — engine: `frontend`, 1 página, imagen + nombre + table formAssignments
   - `roster-beneficiarios-oficina` — engine: `auto`, table + header + footer
   - `constancia-beneficiario` — engine: `backend`, requiresSignature: `true`, text + qr + signature
   - Usar `upsert` por `slug` para ser idempotente
   ```bash
   pnpm db:seed
   ```

3. **Verificador QR** — `apps/web/src/app/verify/[hash]/page.tsx`:
   - Ruta pública (sin auth)
   - Rate limit: 10/IP/hora (Redis + `rate-limiter-flexible`)
   - Buscar `GeneratedReport` por `hash` (SHA-256)
   - Componente `VerifyResult.tsx`: PrimeReact Card + Message verde (válido) / rojo (no encontrado)
   - NO exponer datos sensibles del beneficiario; solo: nombre del template, fecha de generación, quién firmó

4. **Integración en detalle del beneficiario** (cambio aditivo):
   - Localizar el archivo: `grep -r "beneficiar" apps/web/src/app --include="*.tsx" -l`
   - Agregar en la sección de acciones (NO modificar lógica de datos/permisos existente):
     ```tsx
     import { ReportButton } from '@/components/reports/viewer/ReportButton';
     
     <ReportButton reportId="ficha-beneficiario" params={{ beneficiarioId: id }}
       label={t('reports.examples.factSheet.action')} output="pdf" />
     <ReportButton reportId="constancia-beneficiario" params={{ beneficiarioId: id }}
       label={t('reports.examples.certificate.action')} output="pdf" />
     ```

5. **Integración en listado de beneficiarios** (cambio aditivo):
   - Localizar el toolbar del listado
   - Agregar:
     ```tsx
     <ReportButton reportId="roster-beneficiarios-oficina"
       params={{ officeId: selectedOfficeId, status: filterStatus }}
       label={t('reports.examples.roster.action')} output="pdf" />
     ```

6. **i18n — claves de ejemplos** (usar skill `add-translation-key` para 7 idiomas):
   - `reports.examples.factSheet.action`
   - `reports.examples.factSheet.title`
   - `reports.examples.roster.action`
   - `reports.examples.roster.title`
   - `reports.examples.certificate.action`
   - `reports.examples.certificate.title`
   - `reports.verify.title`, `.found`, `.notFound`, `.template`, `.generatedAt`, `.signedBy`

## Rules

- Cambios en módulos de beneficiarios son **ESTRICTAMENTE ADITIVOS** — NO tocar lógica existente
- `data-layer.md`: usar `resolveOfficeScope` del repo, NO reimplementar row-level security
- `auth-acl.md`: constancia necesita `report:pki` además de `report:* read`
- `/verify/[hash]` es pública pero con rate limit; NO exponer p12Bundle ni datos PKI
- Si algo "necesita" tocar lógica existente de beneficiarios → replanificar el diseño

## Validation

```bash
pnpm db:seed
pnpm typecheck && pnpm test

# Manual (checklist completo):
# 1. /reports → 3 plantillas de ejemplo en la lista
# 2. Detalle beneficiario → botones "Descargar ficha" y "Descargar constancia"
# 3. Click "Descargar ficha" → PDF con nombre, foto y tabla de asignaciones
# 4. Listado beneficiarios → botón "Exportar listado" en toolbar
# 5. Click "Exportar listado" → PDF con tabla, header, número de página
# 6. Click "Descargar constancia" → PDF con QR (requiere PKI_INITIALIZED=true)
# 7. Escanear QR del PDF → /verify/[hash] → "Documento auténtico"
# 8. /verify/hash-inexistente → mensaje de error
```
