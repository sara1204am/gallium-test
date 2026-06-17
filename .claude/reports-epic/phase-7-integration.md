<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 7 — Integración Beneficiarios + Verificación QR -->

# Fase 7 — Integración con Beneficiarios y Reportes de Ejemplo

> **Riesgo:** 🟢 BAJO — Cambios aditivos en páginas existentes. El módulo de beneficiarios NO se modifica lógicamente.
> **Skill:** `/rpt-7-integration`
> **Prerequisito:** Todas las fases anteriores completadas.
> **Gate de salida:** Los 3 reportes de ejemplo generan PDF. La página de detalle de beneficiario muestra los botones. El verificador QR devuelve resultado correcto.

---

## Objetivo

Integrar el módulo de reportes en la sección de beneficiarios con 3 reportes de ejemplo pre-seeded. Implementar el verificador público de autenticidad por QR. Los cambios en páginas de beneficiarios son **estrictamente aditivos** — no modificar lógica existente.

---

## Contenido extraído del brief (§27)

### Modelo real `beneficiary` (campos disponibles)

```
firstName, lastName, email, username, genderCt, gradeLevel, cityCt, teacherCt,
birthDate, photo, status, officeId, createdAt
Relaciones: office, personAccount, formAssignments
```

**NO existe modelo de pagos** — por eso no hay certificado de pago.

### Reglas comunes a los 3 reportes

- Datasource: **query whitelisted** server-side (§7), filtrada por scope de oficina del usuario (`resolveOfficeScope`, §14.2)
- Permiso base: `report:*` read
- Textos: claves i18n `reports.examples.*` en los 7 idiomas
- Invocación: `<ReportButton>` / `useReport` — cambio **aditivo** en páginas de beneficiarios

### §27.1 — Ficha individual del beneficiario

```typescript
// reportId: "ficha-beneficiario"
// Engine: frontend (@react-pdf) — una página
// Params: { beneficiarioId: string }

// Query whitelisted: "beneficiary-detail"
// Datos: identidad + demografía (genderCt, gradeLevel, cityCt, teacherCt) +
//        birthDate + photo + office.name + formAssignments

// Canvas:
// - image (foto del beneficiario)
// - text con interpolación "{{firstName}} {{lastName}}"
// - table de formAssignments (nombre del formulario, fecha de asignación, estado)
// - page-number

// Invocación (en la página de detalle del beneficiario):
<ReportButton
  reportId="ficha-beneficiario"
  params={{ beneficiarioId: id }}
  label={t('reports.examples.factSheet.action')}
  output="pdf"
/>
```

### §27.2 — Listado por oficina (roster)

```typescript
// reportId: "roster-beneficiarios-oficina"
// Engine: auto (→ backend si >500 filas)
// Params: { officeId?: string, status?: 'active' | 'inactive' | 'all' }

// Canvas:
// - table: nombre / email / género / ciudad / estado
// - banda summary con KPI: total de beneficiarios
// - page-header con nombre de la oficina
// - page-footer con número de página

// Invocación (en el toolbar del listado de beneficiarios):
<ReportButton
  reportId="roster-beneficiarios-oficina"
  params={{ officeId: selectedOfficeId, status: 'active' }}
  output="pdf"
/>
```

### §27.3 — Constancia con QR + firma

```typescript
// reportId: "constancia-beneficiario"
// Engine: backend (BullMQ + Puppeteer)
// requiresSignature: true → PKI signer
// Params: { beneficiarioId: string }

// Canvas:
// - text (cuerpo de la constancia: "Se certifica que {{firstName}} {{lastName}}...")
// - qr ligado a "{{verifyUrl}}/{{reportHash}}"
// - signature (área reservada para PKI signer)
// - page-number

// Permisos: report:* read + report:pki
// Invocación:
<ReportButton
  reportId="constancia-beneficiario"
  params={{ beneficiarioId: id }}
  label={t('reports.examples.certificate.action')}
  output="pdf"
/>
```

---

## Verificador QR (§8.5)

La ruta `/verify/[hash]` es **pública** (no requiere auth):

```typescript
// apps/web/src/app/verify/[hash]/page.tsx
// - Público: sin auth, sin rate limit agresivo (10/IP/hora sugerido)
// - Recibe hash SHA-256 del PDF firmado
// - Busca en GeneratedReport por hash
// - Si encuentra: muestra metadatos (template name, generatedAt, signerUserId, templateId)
// - Si no: "No se encontró un documento con este código"
// - Decisión de configuración por plantilla: "mostrar preview" vs "solo confirmar autenticidad"
//   → usar publicConfig.hiddenFields para controlar qué se muestra

// Componente verify/
// apps/web/src/components/reports/verify/
//   QrVerifier.tsx    ← Escáner QR (usar cámara del dispositivo)
//   VerifyResult.tsx  ← Resultado: autenticidad + metadatos
```

---

## Queries whitelisted a implementar (Fase 7 completa las queries de Fase 4)

```typescript
// apps/web/src/server/reports/queries/beneficiary-detail.ts
import { db } from '@/server/db';
import { resolveOfficeScope } from '@/server/beneficiaries/beneficiary.service';

export async function beneficiaryDetail(
  params: { beneficiaryId: string },
  userId: string
): Promise<BeneficiaryDetailData> {
  const officeScope = await resolveOfficeScope(userId);
  
  const beneficiary = await db.beneficiary.findFirst({
    where: {
      id: params.beneficiaryId,
      officeId: { in: officeScope },  // Row-level security
      softDelete: false,
    },
    include: {
      office: { select: { name: true } },
      formAssignments: {
        select: { formName: true, assignedAt: true, status: true },
        orderBy: { assignedAt: 'desc' },
        take: 20,
      },
    },
  });
  
  if (!beneficiary) throw new NotFoundError('Beneficiario no encontrado');
  return beneficiary;
}
```

```typescript
// apps/web/src/server/reports/queries/beneficiary-list.ts
export async function beneficiaryList(
  params: { officeId?: string; status?: 'active' | 'inactive' | 'all' },
  userId: string
): Promise<BeneficiaryListData[]> {
  const officeScope = await resolveOfficeScope(userId);
  const targetOffices = params.officeId
    ? [params.officeId].filter(id => officeScope.includes(id))
    : officeScope;
  
  return db.beneficiary.findMany({
    where: {
      officeId: { in: targetOffices },
      status: params.status === 'all' ? undefined : (params.status ?? 'active'),
      softDelete: false,
    },
    include: { office: { select: { name: true } } },
    orderBy: [{ office: { name: 'asc' } }, { lastName: 'asc' }],
  });
}
```

Registrar en `apps/web/src/server/reports/queries/index.ts`:
```typescript
export const whitelistedQueries: Record<string, QueryFn> = {
  'beneficiary-detail': beneficiaryDetail,
  'beneficiary-list': beneficiaryList,
};
```

---

## Seed de las 3 plantillas de ejemplo

```typescript
// apps/web/prisma/seed.ts — agregar al final
// Estas plantillas se crean si no existen (upsert por slug)

const EXAMPLE_TEMPLATES = [
  {
    slug: 'ficha-beneficiario',
    name: 'Ficha del Beneficiario',
    category: 'beneficiarios',
    engine: 'frontend',
    requiresSignature: false,
    datasources: [{ id: 'ds1', name: 'Beneficiario', type: 'internal', config: { queryName: 'beneficiary-detail' }, alias: 'beneficiario' }],
    parameters: [{ name: 'beneficiarioId', type: 'String', required: true }],
    canvasJson: { /* canvasJson mínimo funcional para una página con los elementos del §27.1 */ },
  },
  {
    slug: 'roster-beneficiarios-oficina',
    name: 'Listado de Beneficiarios por Oficina',
    category: 'beneficiarios',
    engine: 'auto',
    requiresSignature: false,
    datasources: [{ id: 'ds1', name: 'Beneficiarios', type: 'internal', config: { queryName: 'beneficiary-list' }, alias: 'beneficiarios' }],
    parameters: [
      { name: 'officeId', type: 'String', required: false },
      { name: 'status', type: 'Enum', options: ['active', 'inactive', 'all'], required: false },
    ],
    canvasJson: { /* canvasJson mínimo con table + page-header + page-footer */ },
  },
  {
    slug: 'constancia-beneficiario',
    name: 'Constancia del Beneficiario',
    category: 'beneficiarios',
    engine: 'backend',
    requiresSignature: true,
    datasources: [{ id: 'ds1', name: 'Beneficiario', type: 'internal', config: { queryName: 'beneficiary-detail' }, alias: 'beneficiario' }],
    parameters: [{ name: 'beneficiarioId', type: 'String', required: true }],
    canvasJson: { /* canvasJson con text, qr, signature, page-number */ },
  },
];
```

---

## Integración en páginas de beneficiarios (cambios aditivos)

### Página de detalle de beneficiario

Localizar: `apps/web/src/app/(dashboard)/beneficiaries/[id]/page.tsx` (o su equivalente real en el repo).

**Agregar** (no modificar lógica existente):
```tsx
// En la sección de acciones del detalle — usar el patrón del repo para toolbar actions
import { ReportButton } from '@/components/reports/viewer/ReportButton';

// Dentro del componente, en la sección de acciones:
<ReportButton
  reportId="ficha-beneficiario"
  params={{ beneficiarioId: id }}
  label={t('reports.examples.factSheet.action')}
  output="pdf"
/>
<ReportButton
  reportId="constancia-beneficiario"
  params={{ beneficiarioId: id }}
  label={t('reports.examples.certificate.action')}
  output="pdf"
/>
```

### Toolbar del listado de beneficiarios

Localizar: el componente de listado de beneficiarios (DataBrowser o tabla).

**Agregar** en el toolbar:
```tsx
<ReportButton
  reportId="roster-beneficiarios-oficina"
  params={{ officeId: selectedOfficeId, status: filterStatus }}
  label={t('reports.examples.roster.action')}
  output="pdf"
/>
```

---

## i18n — Claves finales de ejemplos (7 idiomas)

```json
{
  "reports": {
    "examples": {
      "factSheet": {
        "action": "Descargar ficha",
        "title": "Ficha del beneficiario"
      },
      "roster": {
        "action": "Exportar listado",
        "title": "Listado de beneficiarios"
      },
      "certificate": {
        "action": "Descargar constancia",
        "title": "Constancia del beneficiario"
      }
    },
    "verify": {
      "title": "Verificador de documentos",
      "found": "Documento auténtico",
      "notFound": "No se encontró un documento con este código",
      "template": "Plantilla",
      "generatedAt": "Generado el",
      "signedBy": "Firmado por"
    }
  }
}
```

Usar skill `add-translation-key` para propagar a todos los idiomas.

---

## Pasos de ejecución

### 1. Queries whitelisted de beneficiarios

Implementar `beneficiary-detail.ts` y `beneficiary-list.ts` con row-level security usando `resolveOfficeScope`.

### 2. Página del verificador QR

```
Prompt:
"Implementá la ruta pública /verify/[hash] en apps/web/src/app/verify/[hash]/page.tsx.
Sin auth. Rate limit: 10/IP/hora con rate-limiter-flexible + Redis.
Buscar GeneratedReport por hash (SHA-256). Si encontrado: mostrar VerifyResult.tsx con metadatos
(nombre del template, generado por, fecha, firmado por si tiene signerUserId).
Si no encontrado: mensaje de error. El componente VerifyResult debe ser simple y visualmente claro —
usa PrimeReact Card, Message (verde para válido, rojo para no encontrado), iconos PrimeIcons."
```

### 3. Seed de plantillas de ejemplo

```
Prompt:
"Agregá al seed.ts de apps/web/prisma/seed.ts las 3 plantillas de ejemplo del §27
usando upsert por slug. El canvasJson de cada plantilla debe ser un JSON mínimo funcional
que cumpla el tipo CanvasState (definido en packages/shared/src/types/reports.ts):
- ficha-beneficiario: 1 página con elementos image, text (nombre), table (formAssignments), page-number
- roster-beneficiarios-oficina: 1 página con table (lista), page-header, page-footer
- constancia-beneficiario: 1 página con text (cuerpo), qr, signature, page-number"
```

### 4. Integración en páginas de beneficiarios

Localizar los archivos correctos con `grep -r "beneficiar" apps/web/src/app --include="*.tsx" -l`.
Agregar los `<ReportButton>` como cambios aditivos. No modificar lógica de datos ni permisos existentes.

### 5. i18n — propagar claves de ejemplos

Usar skill `add-translation-key` para los 7 idiomas.

---

## Reglas críticas

- Solo cambios **aditivos** en módulos de beneficiarios — si algo "necesita" cambiar lógica existente, replanificar
- `auth-acl.md`: guard `report:pki admin` para constancia-beneficiario (además de `report:* read`)
- `data-layer.md`: `resolveOfficeScope` es el contrato del repo para row-level security — no reimplementar
- `/verify/[hash]` es pública pero con rate limit; NO exponer datos sensibles del beneficiario en la respuesta
- El `p12Bundle` y claves PKI nunca en respuestas de la ruta verify

---

## Gate de salida (verificación manual completa)

```bash
pnpm db:seed   # Aplica las 3 plantillas de ejemplo

# 1. Abrir /reports → dashboard muestra 3 plantillas en la lista
# 2. Abrir detalle de un beneficiario → aparecen los botones "Descargar ficha" y "Descargar constancia"
# 3. Click "Descargar ficha" → PDF generado con nombre, foto y tabla de asignaciones
# 4. Click en listado de beneficiarios → botón "Exportar listado" en toolbar
# 5. Click "Exportar listado" → PDF con tabla y número de página
# 6. Click "Descargar constancia" → PDF con QR (requiere PKI_INITIALIZED=true)
# 7. Escanear QR del PDF → abre /verify/[hash] → muestra "Documento auténtico"
# 8. Visitar /verify/hash-inventado → muestra error

pnpm typecheck && pnpm test
```

---

## Resumen del módulo completado

Tras la Fase 7, el módulo de reportes está completamente operativo:

- ✅ Editor visual canvas con dnd-kit y 10 tipos de elementos
- ✅ Motor frontend (@react-pdf) y backend (BullMQ + Puppeteer)
- ✅ Sistema PKI con Root CA, firmas PKCS#7 y verificador QR público
- ✅ Motor de fórmulas (formula.js + AI fields)
- ✅ Datasources whitelisted con row-level security
- ✅ Report as API con API Keys y rate limiting
- ✅ Suscripciones programadas (BullMQ repeatable cron)
- ✅ Broadcasting masivo con progreso en tiempo real
- ✅ Marketplace de plantillas con importación
- ✅ Reconocimiento de plantillas con IA Vision
- ✅ 3 reportes de ejemplo en beneficiarios
- ✅ Integración aditiva en páginas de beneficiarios
