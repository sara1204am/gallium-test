# Brief técnico — Módulo de Reportes Inteligente

> **Sistema de generación, diseño y distribución de reportes con IA**
>
> Stack base: monorepo pnpm · Next.js 15.1 · React 19 · TypeScript 5.7 · Prisma 6 · PrimeReact 10 + Tailwind v4 · Dirigido a: Desarrollador full-stack

---

Este documento es tu referencia técnica completa. No es una guía paso a paso: es la especificación de lo que debe existir. Resolvé las dudas que se plantean con Claude.

> **Versión refinada y alineada al código real de gallium-10.** Mantiene la estructura y el texto del brief original (`tmp/brief_modulo_reportes.md`); sólo se corrigen versiones, permisos, estructura de carpetas y librerías a lo que la app ya usa, y se añaden las secciones **25–27** (UI/estilos, reconstrucción desde cero sin afectar otros módulos, y reportes de ejemplo en beneficiarios). **Decisión de alcance:** se **elimina el módulo de reportes actual y se reconstruye desde 0**, reusando la infraestructura existente (BullMQ/Redis, Puppeteer en `apps/worker`, S3, provider de IA, Casbin, next-intl).

---

## Tabla de contenidos

1. [Visión general del módulo](#1-visión-general-del-módulo)
2. [Stack tecnológico y dependencias](#2-stack-tecnológico-y-dependencias)
3. [Estructura de carpetas](#3-estructura-de-carpetas)
4. [Esquema de base de datos (Prisma)](#4-esquema-de-base-de-datos-prisma)
5. [Motor de generación: decisión frontend vs backend](#5-motor-de-generación-decisión-frontend-vs-backend)
6. [Editor visual — Canvas y componentes](#6-editor-visual--canvas-y-componentes)
7. [Data Builder y sistema de parámetros](#7-data-builder-y-sistema-de-parámetros)
8. [Sistema PKI — Firmas digitales self-hosted](#8-sistema-pki--firmas-digitales-self-hosted)
9. [API de invocación desde otras páginas](#9-api-de-invocación-desde-otras-páginas)
10. [Report as API — Endpoints automáticos](#10-report-as-api--endpoints-automáticos)
11. [Suscripciones programadas](#11-suscripciones-programadas)
12. [Broadcasting masivo](#12-broadcasting-masivo)
13. [Reportes públicos](#13-reportes-públicos)
14. [Integración con Casbin](#14-integración-con-casbin)
15. [Marketplace de reportes](#15-marketplace-de-reportes)
16. [Historial de reportes y log local](#16-historial-de-reportes-y-log-local)
17. [Data Lineage — trazabilidad de datos](#17-data-lineage--trazabilidad-de-datos)
18. [Live Preview con datos reales](#18-live-preview-con-datos-reales)
19. [Generación de plantillas con IA (Vision)](#19-generación-de-plantillas-con-ia-vision)
20. [Monitoreo de la cola](#20-monitoreo-de-la-cola)
21. [Variables de entorno completas](#21-variables-de-entorno-completas)
22. [Consideraciones de seguridad](#22-consideraciones-de-seguridad)
23. [Puntos abiertos — resolvelos con Claude](#23-puntos-abiertos--resolvelos-con-claude)
24. [Cómo usar Claude efectivamente en el desarrollo](#24-cómo-usar-claude-efectivamente-en-el-desarrollo)
25. [Convenciones de UI — PrimeReact, Tailwind y estilos](#25-convenciones-de-ui--primereact-tailwind-y-estilos)
26. [Reconstrucción desde cero y no afectar otros módulos](#26-reconstrucción-desde-cero-y-no-afectar-otros-módulos)
27. [Reportes de ejemplo en la sección de beneficiarios](#27-reportes-de-ejemplo-en-la-sección-de-beneficiarios)

---

## 1. Visión general del módulo

Este módulo es un sistema de reportes empresarial completo, construido dentro de una aplicación Next.js existente que ya cuenta con autenticación y control de acceso basado en Casbin. No es una integración con un servicio externo: todo —diseño de plantillas, generación de PDFs, firma digital, distribución— vive dentro del mismo repositorio.

El módulo cubre cuatro responsabilidades principales:

- **Diseño visual** de plantillas de reportes (editor drag & drop)
- **Generación de documentos** PDF y DOCX, tanto en el navegador como en el servidor
- **Distribución** de reportes: descarga directa, email, broadcasting masivo, suscripciones programadas
- **Verificación de autenticidad** mediante QR y firma digital PKI propia

> **Principio fundamental:** el módulo debe poder invocarse desde cualquier otra página de la aplicación con una sola línea de código. Un botón "Descargar ficha" en la página de beneficiarios no debería requerir que el desarrollador sepa nada del motor de reportes subyacente.

---

## 2. Stack tecnológico y dependencias

El módulo se integra sobre el monorepo existente (`apps/web` + `apps/worker`). Versiones **reales** ya instaladas en `apps/web/package.json` (no "último"); lo que no existe se marca como **net-new**.

### 2.1 Frontend — Editor y previsualización

| Paquete | Versión real | Estado | Función |
|---|---|---|---|
| `@dnd-kit/core` · `sortable` · `utilities` | `^6.3.1` / `^10.0.0` / `^3.2.2` | ya instalado | Drag & drop del canvas |
| `@react-pdf/renderer` | `^4.1.6` | ya instalado | Generación PDF en el navegador |
| `chart.js` (+ `d3`) | `^4.4.7` / `^7.9.0` | ya instalado | **Gráficos (NO `recharts`)** |
| `html2canvas` | `^1.4.1` | ya instalado | Captura de canvas a imagen |
| `react-to-print` | `^3.0.5` | ya instalado | Impresión directa |
| `primereact` / `primeicons` | `^10.8.5` / `^7.0.0` | ya instalado | UI del editor (tema `lara-light-blue`, ver §25) |
| `tailwindcss` | `^4.0.0` | ya instalado | Layout (ver §25) |
| `formula.js` | `^2.x` | **net-new** | Motor de fórmulas tipo Excel |
| `pdf-lib` | `^1.17` | **net-new** | Placeholder de firma en PDF |

### 2.2 Backend — Generación y firma

| Paquete | Versión real | Estado | Función |
|---|---|---|---|
| `puppeteer` (en `apps/worker`) | `^24.43.1` | ya instalado | Renderizado headless para PDF complejos |
| `bullmq` / `ioredis` | `^5.34.0` / `^5.4.1` | ya instalado | Cola de trabajos + Redis (`apps/web/src/server/redis.ts`) |
| `@bull-board/api` | `^7.0.0` | ya instalado | Monitor de cola (ver §20) |
| `@aws-sdk/client-s3` + `s3-request-presigner` | `^3.700.0` | ya instalado | Storage S3 (ver §21) |
| `nodemailer` | `^6.9.16` | ya instalado | Envío de reportes por email (`email.job.ts`) |
| `qrcode` | `^1.5.4` | ya instalado | QR verificador embebido en PDF |
| `@anthropic-ai/sdk` / `openai` | `^0.96.0` / `^4.77.0` | ya instalado | IA vía provider policy (ver §19) |
| `rate-limiter-flexible` | `^5.0.4` | ya instalado | Rate limiting (reportes públicos, API) |
| `casbin` / `casbin-prisma-adapter` | `^5.34.0` / `1.9.0` | ya instalado | ACL (ver §14) |
| `crypto` | built-in | nativo | Descifrado de claves PKI (Node.js) |
| `node-forge` | `^1.3` | **net-new** | PKI: certificados X.509 y PKCS#12 |
| `@signpdf/signpdf` + `@signpdf/placeholder-pdf-lib` | última compatible | **net-new** | Embebido de firma PKCS#7 |
| `docx` | `^9.x` | **net-new** | Generación de archivos DOCX |
| `date-fns` + `date-fns-tz` | `^3.x`/`^4.x` | **net-new** | Fechas dinámicas de suscripciones (timezone-aware) |

### 2.3 Sustituciones para no introducir un stack distinto

Para no usar librerías/estilos diferentes a los actuales:

| El original pedía | Usar en su lugar | Por qué |
|---|---|---|
| `recharts` | **`chart.js` (+ `d3`)** | ya están en el repo; un solo motor de gráficos |
| `node-cron` | **BullMQ repeatable/cron jobs** | ya hay scheduler vía BullMQ; no agregar un segundo scheduler (ver §11) |
| "S3 / MinIO genérico" | **`@aws-sdk/client-s3`** ya cableado | patrón presign en `library.service.ts`; reusar `apps/worker/src/storage.ts` |
| `@bull-board/nextjs` propio | **`@bull-board/api`** ya instalado + ruta `/admin/queues` | ver §20 |
| `react-zoom-pan-pinch` | opcional; evaluar zoom con transform CSS | evitar dependencia nueva si no es imprescindible |
| `anthropic` con modelo hardcodeado | **provider policy** `src/server/ai/providers/policy.ts` | abstrae openai/anthropic/ollama con fallback + `ai_prompt_log` (ver §19) |

> ⚠️ **Importante sobre `node-forge`:** la función `forge.pki.decryptRsaPrivateKey()` falla silenciosamente con AES-256 en algunas versiones de Node.js. Siempre usá `crypto.createPrivateKey()` de Node nativo para descifrar, y luego volvé a forge para las operaciones de certificado.

---

## 3. Estructura de carpetas

El módulo vive dentro del monorepo pnpm. El árbol de abajo muestra la **organización lógica**; en la estructura **real** del repo se ubica así:

> - `/app/reports/**`, `/verify`, `/public-reports`, `/api/reports/**` → `apps/web/src/app/(dashboard)/reports/**`, `apps/web/src/app/verify`, `.../public-reports`, `apps/web/src/app/api/reports/**`
> - `/lib/reports/**` (engine, pki, formula, scheduler, delivery) → `apps/web/src/server/reports/**` (**server-only**); el client API (fetchers) va en `apps/web/src/lib` y el hook `useReport` en `apps/web/src/hooks`
> - `/components/reports/**` → `apps/web/src/components/reports/**`
> - `/prisma/schema.prisma` → `apps/web/prisma/schema.prisma` (+ `seed.ts`); las colas en `apps/web/src/server/queues/*.queue.ts` y los jobs pesados (Puppeteer, firmado) en `apps/worker/src/jobs/*.job.ts`
> - `scheduler/cron.ts` es un **wrapper de BullMQ repeatable**, no `node-cron` (ver §11).
>
> Respetá los límites de import de `apps/web/AGENTS.md`: `src/server/**` nunca importa de `src/lib/**`/`src/components/**` y viceversa; `src/app/**` es el punto de encuentro; los tipos compartidos van en `@ga10/shared`.

La separación es por dominio, no por tipo de archivo.

```
/app
  /reports
    /page.tsx                     ← Dashboard principal
    /templates
      /page.tsx                   ← Listado de plantillas
      /[id]
        /page.tsx                 ← Redirección al editor
    /designer
      /[id]/page.tsx              ← Editor visual (canvas)
    /marketplace
      /page.tsx                   ← Catálogo público interno
    /generated
      /page.tsx                   ← Historial de generados
    /admin
      /pki/page.tsx               ← Panel PKI
      /monitor/page.tsx           ← Monitor de cola
  /verify
    /[hash]/page.tsx              ← Verificador QR (público, sin auth)
  /public-reports
    /[slug]/page.tsx              ← Reportes públicos sin auth

  /api/reports
    /generate/route.ts            ← POST: generar reporte
    /status/[jobId]/route.ts      ← GET: estado del job
    /download/[jobId]/route.ts    ← GET: descarga del archivo
    /verify/[hash]/route.ts       ← GET: verificar autenticidad
    /v1/[slug]/route.ts           ← Report as API (endpoint público con API Key)

/components/reports
  /designer                       ← Canvas, toolbar, properties panel, layers
  /data-builder                   ← Query builder, datasource manager
  /viewer                         ← Componente visor inline
  /marketplace                    ← Cards, filtros, búsqueda
  /broadcasting                   ← Wizard de broadcasting (3 pasos)
  /subscription                   ← Wizard de suscripción (5 pasos)
  /verify                         ← Escáner QR + resultado de verificación

/lib/reports
  /engine
    /frontend-engine.ts           ← Generación en navegador (@react-pdf)
    /backend-engine.ts            ← Puppeteer + BullMQ
    /engine-selector.ts           ← Lógica de decisión automática
    /docx-engine.ts               ← Generación DOCX
  /pki
    /root-ca.ts                   ← Init y custodia Root CA
    /intermediate-ca.ts           ← CA intermedia
    /certificate.ts               ← Emisión de certs por usuario/sistema
    /signer.ts                    ← Firma de PDFs con PKCS#7
    /verifier.ts                  ← Verificación de firma y cadena
    /revocation.ts                ← CRL y revocación de certificados
  /formula
    /engine.ts                    ← Wrapper de formula.js + AI fields
    /functions.ts                 ← Funciones sistema (fecha, página, hash, etc.)
  /scheduler
    /cron.ts                      ← Gestión de suscripciones CRON
    /broadcaster.ts               ← Motor de broadcasting paralelo
  /delivery
    /email.ts                     ← Envío por email (Nodemailer)
    /webhook.ts                   ← Envío por webhook

/prisma/schema.prisma             ← Modelos de BD del módulo (se agregan al existente)
```

---

## 4. Esquema de base de datos (Prisma)

Estos modelos se agregan a `apps/web/prisma/schema.prisma`. Los de usuario/auth ya existen; conectás via `userId`/`ownerId`.

> **Convenciones del repo (de `.claude/rules/prisma.md`) que el snippet de abajo debe seguir al implementar:** IDs `String @id @default(uuid()) @db.VarChar(50)` (no `cuid()`); `snake_case` en DB vía `@map("...")`; `createdAt DateTime @default(now()) @map("created_at") @db.Timestamp(0)`; `updatedAt Float` (epoch ms, convención legacy del repo); soft delete `softDelete Boolean? @default(false) @map("soft_delete")`; un `@@index` por columna usada en `where`. Los modelos de reportes **viejos** que se eliminan antes de crear estos se listan en §26.1.

### 4.1 Plantillas y generación

```prisma
model ReportTemplate {
  id                String    @id @default(cuid())
  name              String
  description       String?
  slug              String    @unique  // Para Report as API y reportes públicos
  category          String
  tags              String[]
  version           String    @default("1.0")
  isPublic          Boolean   @default(false)
  isPublished       Boolean   @default(false)
  requiresSignature Boolean   @default(false)
  signatureReason   String?
  engine            String    @default("auto")  // auto | frontend | backend
  canvasJson        Json      // Estado completo del canvas del editor
  datasources       Json      // Array de configuraciones de datasource
  parameters        Json      // Definición de parámetros aceptados
  publicConfig      Json?     // Configuración de acceso público (si aplica)
  thumbnail         String?   // URL de la imagen de preview
  folderId          String?
  ownerId           String
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  versions         ReportTemplateVersion[]
  generatedReports GeneratedReport[]
}

model ReportTemplateVersion {
  id         String   @id @default(cuid())
  templateId String
  version    String
  canvasJson Json
  changelog  String?
  createdAt  DateTime @default(now())
  createdBy  String

  template ReportTemplate @relation(fields: [templateId], references: [id])
}

model GeneratedReport {
  id           String    @id @default(cuid())
  templateId   String
  jobId        String?   @unique  // BullMQ job ID (solo en backend engine)
  status       String    // pending | processing | done | failed
  params       Json      // Parámetros usados en la generación
  output       String    // pdf | docx
  engine       String    // frontend | backend
  filePath     String?   // Path en storage (null para reportes locales)
  fileSize     Int?
  pageCount    Int?
  hash         String?   @unique  // SHA-256 del PDF para QR verificador
  signedAt     DateTime?
  signerUserId String?
  errorMessage String?
  requestedBy  String
  isLocal      Boolean   @default(false)  // Si true, no se guarda enlace
  expiresAt    DateTime?
  createdAt    DateTime  @default(now())

  template ReportTemplate @relation(fields: [templateId], references: [id])
}
```

### 4.2 PKI — Certificados y auditoría

```prisma
model PkiCertificate {
  id                  String   @id @default(cuid())
  type                String   // ROOT_CA | INTERMEDIATE_CA
  commonName          String
  certificate         String   @db.Text
  encryptedPrivateKey String   @db.Text
  serialNumber        String   @unique
  validFrom           DateTime
  validTo             DateTime
  status              String   @default("ACTIVE")  // ACTIVE | REVOKED | EXPIRED
}

model UserCertificate {
  id               String    @id @default(cuid())
  userId           String
  certificate      String    @db.Text
  p12Bundle        Bytes     // Cifrado con PKI_PASSPHRASE, nunca en texto plano
  serialNumber     String    @unique
  validFrom        DateTime
  validTo          DateTime
  status           String    @default("ACTIVE")
  revokedAt        DateTime?
  revocationReason String?
}

model RevokedCertificate {
  id           String   @id @default(cuid())
  serialNumber String   @unique
  revokedAt    DateTime
  reason       String
}

model SignatureAuditLog {
  id                String   @id @default(cuid())
  userId            String
  generatedReportId String
  documentHash      String   // SHA-256 del PDF firmado
  certificateSerial String
  signedAt          DateTime @default(now())
  reason            String
}
```

### 4.3 Suscripciones y broadcasting

```prisma
model ReportSubscription {
  id           String    @id @default(cuid())
  name         String
  templateId   String
  userId       String    // Quien configuró la suscripción
  cronExpr     String    // Expresión CRON estándar
  timezone     String    @default("America/La_Paz")
  params       Json      // Parámetros fijos (algunos pueden ser expresiones dinámicas)
  delivery     Json      // Canal, destinatarios, formato y opciones adicionales
  status       String    @default("ACTIVE")  // ACTIVE | PAUSED | EXPIRED
  runAsService Boolean   @default(false)     // Si true, usa cuenta de servicio
  startsAt     DateTime  @default(now())
  expiresAt    DateTime?
  lastRunAt    DateTime?
  nextRunAt    DateTime?
  createdAt    DateTime  @default(now())

  executions SubscriptionExecution[]
}

model SubscriptionExecution {
  id             String   @id @default(cuid())
  subscriptionId String
  status         String   // success | failed | skipped
  generatedId    String?  // ID del GeneratedReport resultante
  errorMessage   String?
  executedAt     DateTime @default(now())

  subscription ReportSubscription @relation(fields: [subscriptionId], references: [id])
}

model Broadcasting {
  id           String    @id @default(cuid())
  name         String
  templateId   String
  requestedBy  String
  sharedParams Json      // Parámetros comunes a todos los destinatarios
  delivery     Json      // Canal, formato y opciones
  status       String    @default("pending")  // pending | running | paused | done | failed
  totalCount   Int
  sentCount    Int       @default(0)
  failedCount  Int       @default(0)
  startedAt    DateTime?
  completedAt  DateTime?
  createdAt    DateTime  @default(now())

  recipients BroadcastRecipient[]
}

model BroadcastRecipient {
  id             String    @id @default(cuid())
  broadcastingId String
  externalId     String    // ID del beneficiario u otra entidad
  name           String
  email          String?
  extraParams    Json?     // Parámetros específicos que sobreescriben los compartidos
  status         String    @default("pending")  // pending | sent | failed | skipped
  generatedId    String?
  errorMessage   String?
  processedAt    DateTime?

  broadcasting Broadcasting @relation(fields: [broadcastingId], references: [id])
}
```

---

## 5. Motor de generación: decisión frontend vs backend

El selector automático evalúa la complejidad del reporte y decide dónde generar el PDF. El consumidor del módulo no necesita preocuparse por este detalle salvo que quiera forzar uno u otro.

```typescript
// lib/reports/engine/engine-selector.ts

export type Engine = "frontend" | "backend";

interface ComplexityFactors {
  pageCount?: number;          // Estimado por el motor de plantillas
  dataRowCount?: number;       // Filas totales en todos los datasets
  hasSubreports?: boolean;
  hasComplexCharts?: boolean;
  requiresSignature?: boolean;
  requestedEngine?: "auto" | "frontend" | "backend";
}

export function selectEngine(factors: ComplexityFactors): Engine {
  if (factors.requestedEngine && factors.requestedEngine !== "auto") {
    return factors.requestedEngine;
  }

  // Forzar backend en estos casos
  if (
    factors.requiresSignature ||
    (factors.pageCount ?? 0) > 5 ||
    (factors.dataRowCount ?? 0) > 500 ||
    factors.hasSubreports ||
    factors.hasComplexCharts
  ) {
    return "backend";
  }

  return "frontend";
}
```

### 5.1 Frontend engine

Usa `@react-pdf/renderer` para renderizar la plantilla como componentes React y exportar PDF directamente en el navegador. El proceso es:

1. Deserializar el `canvasJson` de la plantilla en componentes React de `@react-pdf`
2. Resolver los bindings de datos con los parámetros recibidos
3. Evaluar fórmulas y campos calculados con `formula.js`
4. Generar el Blob del PDF y disparar la descarga directa

> **Limitación importante:** `@react-pdf/renderer` no puede renderizar HTML arbitrario. Cada tipo de elemento del canvas (`TextBlock`, `TableBlock`, `ImageBlock`, etc.) necesita su propio componente de renderizado específico. Mantenés un mapa: `tipo de elemento → componente PDF`.

### 5.2 Backend engine (BullMQ + Puppeteer)

> En este repo el backend engine **reusa la infraestructura existente**: Puppeteer ya está en `apps/worker` (`^24.43.1`) y BullMQ/Redis ya operan (producers en `apps/web/src/server/queues/*.queue.ts`, consumers en `apps/worker/src/jobs/*.job.ts`). No se monta infra nueva.

```
1. API route recibe la solicitud → crea job en BullMQ → devuelve { jobId }
2. Worker de BullMQ recibe el job:
   a. Carga la plantilla y los parámetros
   b. Resuelve los datasources (fetch a APIs, queries SQL)
   c. Renderiza la plantilla como HTML (mismo sistema de componentes, modo server)
   d. Lanza Puppeteer headless, navega al HTML renderizado en un endpoint interno
   e. Puppeteer genera el PDF con opciones de impresión configuradas
   f. Si requiresSignature=true → pasa por el PKI signer
   g. Guarda el archivo en storage (S3/MinIO)
   h. Actualiza GeneratedReport con status=done y filePath
3. El frontend hace polling a /api/reports/status/[jobId]
   (o se suscribe a SSE para recibir el evento de completado)
```

> ⚠️ **Configuración de Puppeteer en contenedores:** en entornos Docker o serverless necesitás `--no-sandbox` y `--disable-setuid-sandbox`. Los flags exactos varían entre proveedores; investigá cuáles necesita tu entorno de deploy específico antes de hacer pruebas de carga.

---

## 6. Editor visual — Canvas y componentes

El editor es la pantalla más compleja del módulo. Está construido con `@dnd-kit` para el drag & drop y maneja un estado centralizado serializable como JSON.

### 6.1 Estructura del estado del canvas

El `canvasJson` es la representación serializada del diseño completo:

```typescript
interface CanvasState {
  pages: CanvasPage[];
  pageSize: "A4" | "Letter" | "Legal" | { width: number; height: number };
  orientation: "portrait" | "landscape";
  margins: { top: number; right: number; bottom: number; left: number };
  theme?: {
    primaryColor: string;
    fontFamily: string;
    logoUrl?: string;
  };
}

interface CanvasPage {
  id: string;
  elements: CanvasElement[];
}

interface CanvasElement {
  id: string;
  type: ElementType;       // "text" | "image" | "table" | "chart" | "qr" | ...
  x: number;              // Posición en puntos (pt)
  y: number;
  width: number;
  height: number;
  locked: boolean;
  visible: boolean;
  conditionalExpr?: string; // Expresión: "{{activo}} === true"
  binding?: string;         // Campo del datasource: "persona.nombre"
  formula?: string;         // Fórmula: "SUM(pagos.monto)"
  style: ElementStyle;
  props: Record<string, unknown>; // Props específicas del tipo de elemento
}
```

### 6.2 Tipos de elementos del canvas

| Tipo | Props clave | Notas |
|---|---|---|
| `text` | content, fontSize, fontWeight, align, color, lineHeight | Soporta interpolación: `"Hola {{nombre}}"` |
| `table` | columns[], dataBinding, groupBy, showTotals, alternateRows | columns define campo, header, width, format |
| `chart` | chartType, dataBinding, xField, yField, colorField | chart.js en frontend; Puppeteer captura el canvas en backend |
| `qr` | value, size, errorCorrection | value siempre: `"{{verifyUrl}}/{{reportHash}}"` |
| `signature` | signerName, signerRole, showDate, showCert | Área reservada; PKI signer la completa al firmar el PDF |
| `page-number` | format, prefix, suffix | Ej: `"Pág. {{page}} de {{totalPages}}"` |
| `image` | src, fit, alt | src puede ser URL dinámica o base64 |
| `barcode` | value, format, showText | Code128, EAN-13, Code39 |
| `subreport` | templateId, params, renderMode | Incrusta otro reporte. Solo en backend engine. |
| `conditional` | condition, children[] | Muestra/oculta sus hijos según la expresión |

### 6.3 Undo/Redo

Implementá el undo/redo con un stack de snapshots del `canvasJson` completo. No es necesario un diff sofisticado para el MVP; el estado del canvas es relativamente pequeño.

```typescript
// Patrón con useReducer — simple y efectivo
const MAX_HISTORY = 50;

interface HistoryState {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
}

// Cada acción que modifica el canvas hace push al stack past[]
// Ctrl+Z → pop de past, push present a future
// Ctrl+Y → pop de future, push present a past
// Si past.length > MAX_HISTORY → shift() del más antiguo
```

---

## 7. Data Builder y sistema de parámetros

### 7.1 Tipos de datasource

Cada datasource en el campo `datasources` del `ReportTemplate` tiene esta estructura base:

```typescript
interface Datasource {
  id: string;
  name: string;
  type: "rest" | "graphql" | "sql" | "static" | "internal";
  config: DatasourceConfig;    // Específico por tipo
  transformer?: TransformStep[];
  alias: string;               // Cómo se referencia en bindings: "pagos.monto"
}

interface RestDatasourceConfig {
  url: string;         // Soporta interpolación: "/api/beneficiarios/{{params.id}}"
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  auth: "none" | "bearer" | "basic" | "apikey";
  authConfig?: Record<string, string>;
}
```

> **Whitelist de queries (refuerzo del repo):** las queries SQL/internas **no** se construyen libremente desde el cliente; se registran como funciones pre-aprobadas server-side (patrón del *runner* del módulo viejo, que se elimina pero cuyo enfoque se conserva). Es la defensa principal contra inyección/exfiltración. Combinar con anti-SSRF en datasources REST (ver §22).

### 7.2 Variables de sistema inyectadas automáticamente

| Variable | Tipo | Descripción |
|---|---|---|
| `{{currentUser.*}}` | Object | Usuario que generó el reporte (de la sesión) |
| `{{currentDate}}` | Date | Fecha y hora exacta de generación |
| `{{reportId}}` | String | ID del `GeneratedReport` |
| `{{reportHash}}` | String | SHA-256 para el QR verificador |
| `{{verifyUrl}}` | String | URL base: `https://dominio/verify` |
| `{{page}}` | Number | Número de página actual (solo en header/footer) |
| `{{totalPages}}` | Number | Total de páginas del documento |

### 7.3 Motor de fórmulas

Usás `formula.js` como motor base. Los campos calculados tienen tres orígenes:

- **Sistema (built-in):** `COUNT`, `SUM`, `AVG` sobre datasets. Los resolvés antes de pasarlos al motor de fórmulas.
- **Formula.js:** `SUMIF`, `DATEDIF`, `IFS`, y cualquier función compatible con Excel. El motor recibe el dataset como variables accesibles.
- **IA (provider policy):** funciones `AI.summarize()`, `AI.detect_anomaly()`. Se resuelven antes del renderizado con una llamada asíncrona vía el provider de IA del repo (ver §19).

> 🚨 **Seguridad crítica:** nunca ejecutés las expresiones de fórmula con `eval()`. Usá el sandbox de `formula.js` o un evaluador de expresiones controlado. Las fórmulas vienen de usuarios y no son código de confianza.

### 7.4 Validación dinámica de parámetros

```typescript
import { z } from 'zod';

function buildParamsValidator(paramDefs: ParameterDef[]): z.ZodSchema {
  const shape: Record<string, z.ZodType> = {};

  for (const param of paramDefs) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'String':    schema = z.string(); break;
      case 'Number':    schema = z.number(); break;
      case 'Date':      schema = z.coerce.date(); break;
      case 'Boolean':   schema = z.boolean(); break;
      case 'Enum':      schema = z.enum(param.options as [string, ...string[]]); break;
      default:          schema = z.unknown();
    }
    shape[param.name] = param.required ? schema : schema.optional();
  }

  return z.object(shape);
}
```

---

## 8. Sistema PKI — Firmas digitales self-hosted

El módulo implementa su propia infraestructura de clave pública (PKI) sin depender de servicios externos ni pagar por certificados. Esta sección cubre los puntos críticos antes de implementar.

### 8.1 Jerarquía de certificados

```
Root CA          (autofirmado, RSA 4096-bit, vigencia 10 años)
  └── Intermediate CA  (firmado por Root, RSA 2048-bit, vigencia 5 años)
          └── User/System Certificate  (firmado por Intermediate, RSA 2048-bit, vigencia 1 año)
```

El Root CA se genera una sola vez con el script de inicialización. **Nunca se usa directamente para firmar documentos.** La clave privada del Root CA se guarda cifrada en base de datos con AES-256 y su passphrase viene de una variable de entorno.

### 8.2 Bug conocido de node-forge — lectura obligatoria

```typescript
// ❌ ESTO FALLA silenciosamente en ciertos entornos Node.js
const privateKey = forge.pki.decryptRsaPrivateKey(encryptedPem, passphrase);
// privateKey puede ser null sin lanzar error

// ✅ SOLUCIÓN: usar Node.js crypto nativo para descifrar
const keyObject = crypto.createPrivateKey({
  key: encryptedPem,
  format: 'pem',
  passphrase: process.env.PKI_PASSPHRASE!,
});
const unencryptedPem = keyObject.export({ type: 'pkcs1', format: 'pem' }) as string;
// Ahora sí podés pasarlo a forge
const forgeKey = forge.pki.privateKeyFromPem(unencryptedPem);
```

### 8.3 Variables de entorno requeridas para PKI

```bash
PKI_PASSPHRASE=...        # Mínimo 32 caracteres. Nunca rotarla sin migrar las claves.
PKI_ORG_NAME=...          # Nombre en los certificados
PKI_COUNTRY=...           # Código ISO 3166 (ej: BO, CO, AR)
PKI_INITIALIZED=false     # Cambiar a true después del primer init
```

### 8.4 Flujo de firma de un PDF

```typescript
// lib/reports/pki/signer.ts — flujo completo

export async function signPdf(pdfBuffer: Buffer, userId: string): Promise<Buffer> {
  // 1. Obtener el certificado P12 del usuario (o del sistema si es suscripción)
  const userCert = await db.userCertificate.findFirst({
    where: { userId, status: 'ACTIVE' },
  });

  if (!userCert) throw new Error('Sin certificado activo para este usuario');
  if (new Date() > userCert.validTo) throw new Error('Certificado vencido');

  // 2. Verificar que no esté revocado
  const revoked = await db.revokedCertificate.findFirst({
    where: { serialNumber: userCert.serialNumber },
  });
  if (revoked) throw new Error('Certificado revocado');

  // 3. Agregar placeholder al PDF con pdf-lib + @signpdf/placeholder-pdf-lib
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  await pdflibAddPlaceholder({
    pdfDoc,
    reason: 'Reporte oficial',
    contactInfo: `userId:${userId}`,
    name: userCert.commonName,
    location: 'Sistema interno',
    signatureLength: 8192,
  });
  const withPlaceholder = Buffer.from(await pdfDoc.save());

  // 4. Firmar con el P12 del usuario
  const signer = new P12Signer(userCert.p12Bundle, {
    passphrase: process.env.PKI_PASSPHRASE!,
  });
  const signed = await new SignPdf().sign(withPlaceholder, signer);

  // 5. Calcular hash y registrar en audit log
  const hash = crypto.createHash('sha256').update(signed).digest('hex');
  await db.signatureAuditLog.create({
    data: {
      userId,
      generatedReportId: '...',
      documentHash: hash,
      certificateSerial: userCert.serialNumber,
      reason: 'Reporte oficial',
    },
  });

  // 6. Actualizar el GeneratedReport con el hash para el QR
  await db.generatedReport.update({
    where: { ... },
    data: { hash, signedAt: new Date(), signerUserId: userId },
  });

  return signed;
}
```

### 8.5 Verificación por QR

La ruta `/verify/[hash]` es pública (no requiere auth). Recibe el hash SHA-256 del PDF firmado, busca en `GeneratedReport`, y devuelve los metadatos. El hash se calcula sobre el PDF ya firmado, así cualquier modificación posterior lo invalida.

> **Consideración de diseño:** cuando el verificador recibe un hash válido, ¿debe mostrar el PDF completo o solo los metadatos? Esto depende de si el reporte contiene datos sensibles. El módulo debe permitir configurar esto por plantilla: `"mostrar preview"` o `"solo confirmar autenticidad"`. Definilo antes de implementar la pantalla de verificación.

---

## 9. API de invocación desde otras páginas

Este es uno de los requisitos más importantes: el módulo debe ser consumible desde cualquier página de la aplicación con el mínimo de código posible.

### 9.1 Hook `useReport`

```typescript
// Uso desde cualquier página Next.js
import { useReport } from '@/lib/reports/hooks/use-report';

function BeneficiaryPage({ id }: { id: string }) {
  const { generate, status, progress, downloadUrl, error } = useReport({
    reportId: 'ficha-beneficiario',
    params: {
      beneficiarioId: id,
      maxFamiliares: 5,
      fechaDesde: '2024-01-01',
      mostrarHistorial: true,
    },
    output: 'pdf',    // 'pdf' | 'docx' | 'preview'
    engine: 'auto',   // 'auto' | 'frontend' | 'backend'
  });

  return (
    <button onClick={generate} disabled={status === 'processing'}>
      {status === 'processing' ? `Generando... ${progress}%` : 'Descargar ficha'}
    </button>
  );
}
```

### 9.2 Componente `<ReportButton />`

```tsx
<ReportButton
  reportId="certificado-pago"
  params={{ beneficiarioId: id, pagoId: paymentId }}
  label="Descargar certificado"
  output="pdf"
  onGenerated={(url) => toast.success('PDF listo')}
/>
```

### 9.3 Componente `<ReportViewer />`

```tsx
<ReportViewer
  reportId="ficha-beneficiario"
  params={{ beneficiarioId: id }}
  mode="panel"       // "inline" | "modal" | "panel"
  height={600}
/>
```

> **Decisión a resolver:** el `ReportViewer` en modo `"inline"` puede mostrar el PDF en un `<iframe>` o renderizar el HTML del reporte directamente en el DOM. La primera opción es más simple pero requiere que el PDF ya esté generado y almacenado. La segunda permite interactividad pero complica la arquitectura. Evaluá cuál conviene según el caso de uso más frecuente en tu aplicación.

---

## 10. Report as API — Endpoints automáticos

Cada reporte publicado genera automáticamente endpoints REST. El `slug` del `ReportTemplate` determina la URL.

### 10.1 Endpoints generados

| Método | Path | Comportamiento |
|---|---|---|
| `GET` | `/api/v1/reports/[slug]` | Genera y devuelve el PDF directamente (stream) |
| `GET` | `/api/v1/reports/[slug]/meta` | Parámetros, versión y esquema JSON del reporte |
| `POST` | `/api/v1/reports/[slug]/async` | Encola generación, devuelve `{ jobId }` |
| `GET` | `/api/v1/reports/[slug]/preview` | HTML renderizado, sin descarga |

### 10.2 Ejemplo de uso

```bash
curl https://mi-sistema.org/api/v1/reports/ficha-beneficiario \
  -H "X-API-Key: sk_live_xxxx" \
  -G -d "beneficiarioId=1234&maxFamiliares=5&output=pdf" \
  --output ficha.pdf
```

### 10.3 Autenticación con API Key

Los endpoints de Report as API usan API Keys propias del módulo, independientes del sistema de auth de la aplicación. Cada key tiene permisos específicos (qué reportes puede generar) y rate limiting configurable por clave (con `rate-limiter-flexible` + Redis, ya instalados).

> **Punto a resolver:** el almacenamiento de API Keys debe usar el mismo patrón que Stripe: guardar solo el hash de la key (con `bcryptjs`, ya instalado, cost 12), nunca en texto plano. Al crearla se muestra una sola vez al usuario. Investigá esta implementación antes de escribir el endpoint de creación de keys.

---

## 11. Suscripciones programadas

Las suscripciones ejecutan reportes en horarios definidos por expresiones CRON y los entregan por email u otros canales.

> ⚠️ **Sustitución para este repo: NO usar `node-cron`.** Usá **BullMQ repeatable/cron jobs** (la app ya programa trabajos así con BullMQ/Redis). `instrumentation.ts` **ya existe** en `apps/web` — registrá ahí el arranque. El código de abajo es **ilustrativo del flujo** (crear/pausar/reprogramar por `subscriptionId`); al implementar, reemplazá `node-cron` por un repeatable job de BullMQ cuya key sea el id de la suscripción.

### 11.1 Inicialización del scheduler

```typescript
// instrumentation.ts (Next.js 14 — se ejecuta al arrancar el servidor)
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initScheduler } = await import('./lib/reports/scheduler/cron');
    await initScheduler();
  }
}

// lib/reports/scheduler/cron.ts
const scheduledJobs = new Map<string, cron.ScheduledTask>();

export async function initScheduler() {
  const subscriptions = await db.reportSubscription.findMany({
    where: { status: 'ACTIVE' },
  });
  for (const sub of subscriptions) {
    scheduleSubscription(sub);
  }
}

export function scheduleSubscription(sub: ReportSubscription) {
  const job = cron.schedule(sub.cronExpr, () => executeSubscription(sub.id), {
    timezone: sub.timezone,
  });
  scheduledJobs.set(sub.id, job);
}

// Al crear/editar/pausar una suscripción, actualizás el Map en runtime
export function unscheduleSubscription(subId: string) {
  scheduledJobs.get(subId)?.stop();
  scheduledJobs.delete(subId);
}
```

### 11.2 Parámetros dinámicos de fecha

Los parámetros de fecha en suscripciones son expresiones evaluadas en el momento de la ejecución, no fechas fijas:

```typescript
type DynamicDateExpr =
  | 'inicio_mes_anterior'
  | 'fin_mes_anterior'
  | 'inicio_mes_actual'
  | 'fin_mes_actual'
  | 'hace_7_dias'
  | 'hace_30_dias'
  | 'hoy'
  | 'ayer';

function resolveDynamicParam(expr: string, executionDate: Date, timezone: string): Date {
  // Usar date-fns-tz para calcular en la zona horaria correcta
  switch (expr) {
    case 'inicio_mes_anterior':
      return startOfMonth(subMonths(executionDate, 1));
    case 'fin_mes_anterior':
      return endOfMonth(subMonths(executionDate, 1));
    // ... etc
  }
}
```

> ⚠️ **Zona horaria:** programá la ejecución con el patrón/cron de BullMQ, pero las fechas dinámicas también deben calcularse en la zona horaria de la suscripción, no en UTC. Usá `date-fns-tz` para todos los cálculos de fecha dentro de `executeSubscription`.

---

## 12. Broadcasting masivo

El broadcasting genera el mismo reporte personalizado para múltiples destinatarios en paralelo, con cada reporte teniendo sus propios parámetros individuales.

### 12.1 Arquitectura del broadcaster

```typescript
// lib/reports/scheduler/broadcaster.ts

export async function startBroadcast(broadcastId: string) {
  await db.broadcasting.update({
    where: { id: broadcastId },
    data: { status: 'running', startedAt: new Date() },
  });

  const broadcasting = await db.broadcasting.findUnique({
    where: { id: broadcastId },
    include: { recipients: { where: { status: 'pending' } } },
  });

  // Agregar un job de BullMQ por cada destinatario
  // BullMQ maneja la concurrencia según BULLMQ_CONCURRENCY
  for (const recipient of broadcasting!.recipients) {
    await broadcastQueue.add('generate-for-recipient', {
      broadcastId,
      recipientId: recipient.id,
      templateId: broadcasting!.templateId,
      params: {
        ...broadcasting!.sharedParams,
        ...recipient.extraParams,  // Los params del destinatario sobreescriben los compartidos
        externalId: recipient.externalId,
      },
      delivery: {
        ...broadcasting!.delivery,
        email: recipient.email,  // Email específico del destinatario
      },
    });
  }
}
```

### 12.2 Worker de broadcasting

```typescript
broadcastWorker.on('completed', async (job) => {
  const { broadcastId } = job.data;

  // Actualizar conteo atómico
  await db.broadcasting.update({
    where: { id: broadcastId },
    data: { sentCount: { increment: 1 } },
  });

  // Emitir progreso por SSE
  broadcastSSE.emit(broadcastId, {
    type: 'progress',
    recipientId: job.data.recipientId,
    status: 'sent',
    timestamp: new Date().toISOString(),
  });

  // Verificar si se completó el broadcasting
  const updated = await db.broadcasting.findUnique({ where: { id: broadcastId } });
  if ((updated!.sentCount + updated!.failedCount) >= updated!.totalCount) {
    await db.broadcasting.update({
      where: { id: broadcastId },
      data: { status: 'done', completedAt: new Date() },
    });
  }
});
```

### 12.3 Progreso en tiempo real con SSE

El frontend se suscribe a `/api/reports/broadcasting/[id]/progress` para recibir actualizaciones sin polling.

> **Decisión a resolver / contexto del repo:** ya existe un **WebSocket hub en `apps/worker`** y el worker emite progreso con `job.updateProgress()`; **reusá ese transporte** antes de añadir SSE nuevo. Si preferís SSE, en App Router (Next 15) se implementan con `Response` + `ReadableStream`; en multi-instancia, respaldá con **Redis pub/sub** (ya disponible) para no perder eventos según la instancia.

### 12.4 CSV de destinatarios con parámetros por fila

El broadcaster soporta importar destinatarios desde CSV donde cada fila puede tener parámetros propios:

```csv
id,nombre,email,maxFamiliares,mostrarHistorial
1234,Juan Pérez,juan@email.com,5,true
1235,María Torres,m.torres@email.com,3,false
1236,Carlos Arias,,2,true    ← sin email: se omite en entrega por email
```

---

## 13. Reportes públicos

Algunos reportes pueden generarse sin autenticación. Útil para estadísticas públicas, formularios de solicitud o información de acceso libre.

### 13.1 Configuración de acceso público

```typescript
// Parte del campo publicConfig en ReportTemplate
interface PublicReportConfig {
  isPublic: boolean;
  publicSlug: string;          // URL: /public-reports/[slug]
  paramsLocked: boolean;       // Si true, los params son fijos del template
  showWatermark: boolean;      // Agrega "Copia no oficial" al reporte
  requireCaptcha: boolean;
  rateLimitPerIp: number;      // Generaciones por IP por hora (0 = sin límite)
  globalRateLimit: number;     // Límite total entre todos los IPs por hora
  expiresAt?: Date;
  hiddenFields: string[];      // IDs de elementos del canvas que no se renderizan en modo público
}
```

### 13.2 Middleware de acceso

La ruta `/public-reports/[slug]` bypasea el middleware de autenticación principal. Sin embargo, sí corre el rate limiter por IP usando Redis. La generación siempre usa el backend engine con una cuenta de servicio.

> ⚠️ **Riesgo a mitigar:** los reportes públicos pueden ser abusados para saturar el backend. El rate limiting por IP es obligatorio. Implementá también un límite global de generaciones públicas por período (ej: máximo 1000/hora entre todos los IPs). Sin ambos límites, un atacante puede evadir el límite por IP usando proxies.

---

## 14. Integración con Casbin

El módulo se integra con el **Casbin real** de la app (`apps/web/src/server/auth/acl.ts` + políticas en `apps/web/prisma/seed.ts`). El recurso `report:*` **ya existe** seeded. Esta sección reemplaza los recursos/acciones inventados del original por lo que realmente existe.

### 14.1 Modelo de permisos REAL

Modelo (de `acl.ts`): `r = sub, obj, act` con `keyMatch(r.obj, p.obj)` y `(r.act == p.act || p.act == "admin" || p.act == "*")`.

- **Sujeto:** `role:<nombre>` · `user:<id>` / `user:self`.
- **Objeto:** `<recurso>:<scope>` (comodín `*` vía `keyMatch`): `report:*`, `office:<id>`, `beneficiary:self`.
- **Acciones reales:** `read | write | delete | admin | *` (una policy `admin`/`*` matchea cualquier acción).
- **Storage:** tabla `casbin_rule` (`ptype='p'` grants; `ptype='p_deny'` denegaciones por usuario). Recarga vía Redis pub/sub canal `acl:reload` o CLI `ga10 acl reload`.
- **Enforcement (en la capa de SERVICIO, no en el route):** `enforce(roles, obj, act)` / `enforceForUser(prisma, userId, roles, obj, act)`; patrón `requireXRead/Write/Admin` que lanza `ForbiddenError`. El Route Handler usa `withAuth` y pasa `claims.roles`.
- **Roles reales:** `superadmin`, `admin`, `editor`, `viewer`, `auditor`, `beneficiary`.

```
# Políticas que YA existen en seed.ts (no se tocan):
['role:superadmin', '*',         '*'     ]
['role:admin',      'report:*',   'admin' ]
['role:editor',     'report:*',   'write' ]
['role:viewer',     'report:*',   'read'  ]

# Mapeo del original → real: create/update → write, execute (generar) → read, share → write/admin.
# Sub-recursos NUEVOS para los subsistemas (agregar SOLO estas tuplas, luego `pnpm db:seed` + reload):
['role:editor', 'report:schedule',    'write']   # suscripciones
['role:admin',  'report:broadcast',   'write']   # broadcasting masivo
['role:editor', 'report:marketplace', 'read' ]   # marketplace
['role:admin',  'report:publish',     'write']   # publicar plantilla
['role:admin',  'report:public',      'admin']   # reportes públicos
['role:admin',  'report:pki',         'admin']   # PKI / firmar
['role:admin',  'report:apikey',      'admin']   # Report-as-API keys
['role:admin',  'datasource:*',       'admin']   # gestión de datasources
```

### 14.2 Row-level security en datasources

Los datasources usan variables del usuario actual para filtrar datos automáticamente, sin que el usuario pueda evadir los filtros:

```typescript
// En la URL de un datasource REST (scope por oficina del usuario)
"/api/beneficiarios?officeId={{currentUser.officeIds}}"

// En una query whitelisted (ver §7): el filtro por oficina se aplica server-side
// con el patrón real `resolveOfficeScope` / `narrowOfficeScope` (beneficiary.service.ts),
// usando los `officeIds` del claim JWT.

// El motor inyecta currentUser ANTES de resolver el datasource, así un usuario
// de una oficina solo ve los datos de su oficina aunque el reporte sea el mismo.
```

---

## 15. Marketplace de reportes

El marketplace es un catálogo interno donde los usuarios descubren, importan y publican plantillas.

### 15.1 Estados de una plantilla

```
borrador      → Solo visible para el autor
en_revision   → El autor la envió para aprobación por admin
publicada     → Visible en el marketplace (aprobada)
deprecada     → No aparece en búsquedas pero sigue funcionando para quien la usa
```

### 15.2 Importar desde el marketplace

Importar una plantilla crea una copia independiente en el workspace del usuario. Los cambios del usuario no afectan la original. Si la plantilla original se actualiza, el usuario recibe una notificación con opción de sincronizar o ignorar.

> **Punto a resolver:** ¿qué pasa con los datasources cuando se importa una plantilla? Los datasources pueden referenciar APIs internas que no existen en el contexto del importador. Necesitás un flujo de "configuración de datasources" que el usuario complete después de importar. Definí cuáles datasources son portables (estáticos, APIs públicas) y cuáles requieren reconfiguración (APIs internas, queries SQL a BDs propias).

---

## 16. Historial de reportes y log local

### 16.1 Modo online — con enlace persistente

Cuando `isLocal=false`, el reporte se guarda en storage y el `GeneratedReport` almacena el `filePath`. El historial muestra enlace de descarga, hash SHA-256, estado de firma, y acciones disponibles (ver, descargar, compartir, QR verificador, duplicar parámetros).

### 16.2 Modo local — log sin enlace

Cuando `isLocal=true` (reportes generados en el frontend, o configurados explícitamente), el `GeneratedReport` se crea sin `filePath`. El historial muestra el registro pero sin enlace de descarga.

```json
{
  "timestamp": "2024-05-24T14:32:05Z",
  "reportName": "Ficha Beneficiario",
  "params": { "beneficiarioId": "1234", "maxFamiliares": 5 },
  "result": "ok",
  "fileSizeBytes": 251000,
  "durationMs": 1200,
  "engine": "frontend",
  "hasLink": false
}
```

---

## 17. Data Lineage — trazabilidad de datos

El Data Lineage muestra, para cada campo del reporte, de dónde viene el dato: qué datasource, qué transformación y qué formato se aplicó.

No requiere infraestructura adicional. Es una vista derivada del `canvasJson`. Al seleccionar un elemento en el editor, el panel de lineage recorre la cadena:

```
binding            → datasource → config del datasource
formula aplicada   → tipo de transformación
formato final      → cómo se muestra al usuario
```

**Ejemplo de representación visual:**

```
nombre_completo
  → DS-1 (REST: /beneficiarios/{{id}})
  → CONCAT(nombre, " ", apellido)
  → UPPER_FIRST
  → Texto plano

total_pagos
  → DS-2 (SQL: pagos WHERE fecha BETWEEN params)
  → SUM(monto)
  → $#,##0.00

resumen_ia
  → Provider de IA ← dataset completo
  → AI.summarize(maxWords=80)
  → Texto plano
```

---

## 18. Live Preview con datos reales

El editor tiene dos modos de preview:

**Modo mock (automático):** usa los datos de ejemplo configurados en cada datasource. Se actualiza en tiempo real con cada cambio en el canvas. Sin llamadas a API.

**Modo real (manual):** el usuario configura los parámetros en el panel lateral y hace clic en "Actualizar preview". Se resuelven los datasources reales y se renderiza el resultado. No se actualiza automáticamente (costaría una llamada por keystroke).

El campo actualmente seleccionado en el canvas se resalta en el preview con un overlay visual (borde amarillo + opacidad reducida en el resto), para que el diseñador vea exactamente qué campo está editando con datos reales.

---

## 19. Generación de plantillas con IA (Vision)

El usuario puede subir un PDF, imagen o DOCX existente y la IA analiza la estructura para generar automáticamente un `canvasJson` de plantilla.

### 19.1 Flujo de importación

```typescript
// POST /api/reports/ai/recognize-template

async function recognizeTemplate(file: Buffer, mimeType: string) {
  // 1. Convertir a imagen si es PDF o DOCX
  //    PDF  → primera página como PNG con pdf-lib + sharp
  //    DOCX → convertir a PDF primero (LibreOffice), luego a PNG

  // 2. Enviar a Vision VÍA EL PROVIDER POLICY del repo (NO llamar anthropic directo
  //    ni hardcodear el modelo). `src/server/ai/providers/policy.ts` resuelve el
  //    proveedor (openai/anthropic/ollama) con fallback; registrá la llamada en
  //    `ai_prompt_log` con un `surface`/`feature` tag (como los prompts existentes).
  const response = await runVision({
    feature: 'reports:recognize-template',
    image: { mediaType: 'image/png', dataBase64: base64Image },
    prompt: TEMPLATE_RECOGNITION_PROMPT,
    maxTokens: 4096,
  });

  // 3. Parsear el JSON del canvasJson generado por la IA
  // 4. Devolver la plantilla parcial para revisión y ajuste del usuario
}
```

El prompt de reconocimiento debe pedir a la IA:
- Estructura de la página (header, body, footer, columnas)
- Elementos identificados con tipo y posición aproximada en porcentaje
- Variables dinámicas detectadas (texto que parece un dato variable)
- Paleta de colores y tipografía usada
- Confianza estimada por sección (0–100%)
- Responder **solo** con JSON válido que sea un `canvasJson` parcial

> ⚠️ **Expectativa a comunicar:** la precisión varía según la complejidad del documento. Para documentos simples (logo + tabla + footer) la detección es muy buena. Para documentos elaborados con múltiples columnas y elementos superpuestos, el resultado necesitará ajuste manual. Mostrá el indicador de confianza por sección en la UI para que el usuario sepa dónde revisar.

---

## 20. Monitoreo de la cola

El panel de administración muestra el estado de los workers y los jobs en tiempo real.

> **Contexto del repo:** `@bull-board/api` **ya está instalado** y existe la ruta **`/admin/queues`**. Reusalos para el panel base; construí UI propia solo para las métricas específicas de abajo. No instalar un dashboard nuevo desde cero.

### Métricas clave a exponer

- Jobs por estado: `waiting`, `active`, `completed`, `failed`, `delayed`
- Throughput: jobs completados por hora (gráfico de las últimas 24h)
- Tiempo promedio de generación por tipo de reporte
- Workers activos y su job actual con progreso
- Tasa de error: % de jobs fallidos en el período
- Uso de caché: hit/miss ratio de reportes cacheados en Redis

---

## 21. Variables de entorno completas

```bash
# Marcadas: [existe] ya configurada en el repo · [nueva] a agregar.

# Base de datos / Redis
DATABASE_URL=postgresql://usuario:password@host:5432/dbname   # [existe]
REDIS_URL=redis://host:6379                                   # [existe]

# Storage S3 (ya cableado con @aws-sdk/client-s3; confirmar nombres reales
# en apps/worker/src/storage.ts y library.service.ts)
STORAGE_ENDPOINT=https://...   # [existe]
STORAGE_ACCESS_KEY=...         # [existe]
STORAGE_SECRET_KEY=...         # [existe]
STORAGE_BUCKET=reports         # [existe]
STORAGE_REGION=us-east-1       # [existe]

# PKI — nuevo subsistema; nunca en texto plano
PKI_PASSPHRASE=...             # [nueva] Mínimo 32 caracteres. Rotarla requiere migrar todas las claves.
PKI_ORG_NAME=Mi Organización   # [nueva]
PKI_COUNTRY=BO                 # [nueva] Código ISO 3166
PKI_INITIALIZED=false          # [nueva] true tras el primer init exitoso

# Email (Nodemailer) — usado por email.job.ts
SMTP_HOST=smtp.proveedor.com   # [existe]
SMTP_PORT=587                  # [existe]
SMTP_SECURE=false              # [existe] true para puerto 465
SMTP_USER=...                  # [existe]
SMTP_PASS=...                  # [existe]
SMTP_FROM=reportes@mi-org.com  # [existe]

# IA — vía provider policy (openai/anthropic)
ANTHROPIC_API_KEY=sk-ant-...   # [existe]
OPENAI_API_KEY=...             # [existe]

# Aplicación
NEXT_PUBLIC_APP_URL=https://mi-sistema.org            # [existe] (confirmar)
REPORT_VERIFY_BASE_URL=https://mi-sistema.org/verify  # [nueva] (confirmar)

# Cola y performance
BULLMQ_CONCURRENCY=2              # [existe] default del repo
REPORT_CACHE_TTL=3600             # [nueva] caché de reportes con parámetros idénticos
MAX_PUBLIC_REPORTS_PER_HOUR=1000  # [nueva] rate limit global de reportes públicos
REPORT_JOB_TIMEOUT_MS=120000      # [nueva] timeout máximo por job
MAX_JOB_RETRIES=3                 # [nueva] reintentos antes de marcar como fallido
```

---

## 22. Consideraciones de seguridad

### 22.1 Puntos críticos — no negociables

> 🚨 **Nunca `eval()` para fórmulas.** Las fórmulas vienen de usuarios. Usá el sandbox de `formula.js` o un evaluador de expresiones aislado. Este es el vector de ataque más común en sistemas que procesan expresiones de usuario.

> 🚨 **Sanitizar URLs de datasources (SSRF).** Un datasource tipo REST con URL maliciosa podría acceder a servicios internos (`http://localhost:5432`, `http://169.254.169.254`, rangos de IP privados). Validá que las URLs apunten solo a hosts permitidos antes de ejecutar el fetch.

> 🚨 **Claves PKI cifradas siempre.** Las claves privadas nunca se loguean, nunca aparecen en respuestas de API, nunca se almacenan sin cifrar. La passphrase solo existe en variables de entorno. Un leak del `p12Bundle` sin la passphrase no compromete las firmas.

### 22.2 Validación de parámetros en todos los endpoints

Todo parámetro que el usuario envíe al generar un reporte debe validarse contra el schema definido en la plantilla. Nunca confíes en que el cliente envía los tipos correctos.

```typescript
// Construir el validador dinámicamente a partir de la definición del template
function buildParamsValidator(paramDefs: ParameterDef[]): z.ZodSchema {
  const shape: Record<string, z.ZodType> = {};
  for (const param of paramDefs) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'String':  schema = z.string().max(500); break;
      case 'Number':  schema = z.number().finite(); break;
      case 'Date':    schema = z.coerce.date(); break;
      case 'Boolean': schema = z.boolean(); break;
      case 'Enum':    schema = z.enum(param.options as [string, ...string[]]); break;
      default:        schema = z.unknown();
    }
    shape[param.name] = param.required ? schema : schema.optional();
  }
  return z.object(shape).strict(); // .strict() rechaza campos no declarados
}
```

### 22.3 Rate limiting por endpoint

| Endpoint | Límite sugerido |
|---|---|
| `POST /api/reports/generate` | 60 por usuario por hora |
| `POST /api/reports/broadcasting/start` | 5 por usuario por hora |
| `GET /api/v1/reports/[slug]` (API Key) | Configurable por key |
| `/public-reports/[slug]` | 10 por IP por hora + límite global |
| `POST /api/reports/ai/recognize-template` | 10 por usuario por hora |

---

## 23. Puntos abiertos — resolvelos con Claude

Los siguientes puntos no tienen una respuesta única correcta. Analizalos en el contexto de tu infraestructura y sistema, y consultá a Claude con el contexto específico de tu implementación:

> **Contexto que el repo ya resuelve (para acotar los huecos, sin cerrarlos):** *Almacenamiento* → S3 ya cableado con `@aws-sdk/client-s3` (presign en `library.service.ts`, lectura en `apps/worker/src/storage.ts`); *Notificaciones push* → ya hay WebSocket hub en el worker + progreso BullMQ + Redis pub/sub; *Monitor de cola* → `@bull-board/api` instalado + ruta `/admin/queues`. El resto se mantiene abierto intencionalmente.

| Punto | Contexto para pensar |
|---|---|
| **Almacenamiento de archivos** | ¿S3, MinIO local, o filesystem? Depende del deploy: cloud vs on-premise. Definí la interfaz de storage primero (`get`, `put`, `delete`, `getSignedUrl`) y conectá la implementación concreta después. Así podés cambiar el backend sin tocar el código que usa el storage. |
| **Caché de reportes** | ¿Cuándo tiene sentido cachear? Si los parámetros son idénticos y el datasource no cambió, podés devolver el mismo PDF de Redis. El desafío es la invalidación: ¿cómo sabés cuándo el datasource subyacente cambió? |
| **Colaboración en el editor** | ¿Necesitás colaboración simultánea tipo Figma, o es suficiente un lock optimista que avise si alguien más está editando? La primera opción requiere CRDTs (Yjs o similar) y es significativamente más compleja. |
| **Conversión DOCX a PDF** | Para el engine de DOCX necesitás conversión a PDF para vista previa. LibreOffice headless funciona pero es pesado (300MB+ de imagen Docker). Evaluá si la vista previa de DOCX es un requisito real o podés mostrar solo la vista previa HTML. |
| **Thumbnails de plantillas** | ¿Cómo generarlos? Opciones: Puppeteer al guardar (costoso), captura manual del editor (inconsistente), thumbnail generado en la primera generación del reporte (lazy), o ninguno y usar un placeholder por categoría. |
| **Notificaciones push** | Para broadcasting y jobs largos: ¿SSE, WebSockets, o polling? SSE es más simple pero unidireccional. WebSockets permiten comunicación bidireccional. Polling es lo más simple pero menos eficiente. En múltiples instancias, todos necesitan Redis pub/sub. |
| **Importación de JasperReports** | El formato `.jrxml` es XML complejo con muchas variantes. La IA puede ayudar a parsear y convertir, pero la cobertura no será del 100%. Definí el subconjunto de elementos que vale la pena soportar (texto, tabla simple, imagen, campos estáticos) y documentá qué no se importa. |
| **Deduplicación de reportes idénticos** | Si dos usuarios generan el mismo reporte con los mismos parámetros en el mismo segundo, ¿creás dos jobs o uno solo? La deduplicación es una mejora de performance, no un requisito funcional, pero vale la pena pensar la interfaz antes que sea un problema. |

---

## 24. Cómo usar Claude efectivamente en el desarrollo

Este módulo es complejo. Claude puede escribir el 80% del código, pero la calidad de la ayuda depende directamente de cómo planteás las preguntas.

### 24.1 Principios para consultas efectivas

- **Incluí siempre el código relevante.** "Tengo un error con node-forge" es menos útil que "tengo este código específico y este error específico con este stack trace".
- **Descomponé los problemas complejos.** En vez de pedir "implementá el editor completo", pedí "implementá el sistema de drag & drop para elementos del canvas con `@dnd-kit`, el elemento seleccionado debe mostrar handles de resize, el estado se maneja con `useReducer`".
- **Iterá sobre el código generado.** Usá Claude para revisar lo que generó: "revisá este código buscando problemas de seguridad" o "¿hay edge cases en este flujo que no estoy manejando?".
- **Especificá el formato de salida.** Si no lo pedís, puede omitirlo: TypeScript tipado, manejo de errores con tipos explícitos, tests unitarios, comentarios en puntos no obvios.
- **Pegá el schema de Prisma cuando sea relevante.** Claude genera código más preciso cuando conoce los tipos exactos de tus modelos.
- **Leé las reglas del repo primero.** Antes de tocar un archivo, revisá el `AGENTS.md` del directorio y las `.claude/rules/*.md` cuyo `paths:` matchee (server-layer, prisma, react-patterns, auth-acl, security, i18n, worker). Usá las skills: `new-module`, `add-api-endpoint`, `add-prisma-migration`, `add-background-job`, `add-websocket-event`, `convert-form-to-modal`, `new-page`, `add-translation-key`.

### 24.2 Prompts de inicio por módulo

| Módulo | Prompt de inicio concreto |
|---|---|
| Canvas editor | `"Implementá el sistema de selección y movimiento de elementos en el canvas usando @dnd-kit. El elemento seleccionado debe mostrar handles de resize en sus 8 puntos. El estado se maneja con useReducer siguiendo esta interfaz: [pegá CanvasState]. Usá TypeScript estricto."` |
| Motor de fórmulas | `"Integrá formula.js para evaluar expresiones sobre un objeto de datos arbitrario. Las variables del dataset deben ser accesibles como {{datasource.campo}}. Incluí manejo de errores si la fórmula es inválida y un resultado de tipo FormulaResult con { value, error? }."` |
| PKI — init Root CA | `"Implementá la función initializeRootCA con node-forge que genere un Root CA autofirmado RSA 4096-bit. Guardá el certificado PEM y la clave privada cifrada con AES-256 en la BD via Prisma usando este modelo: [pegá modelo PkiCertificate]. La passphrase viene de process.env.PKI_PASSPHRASE."` |
| BullMQ worker | `"Creá un worker BullMQ para generación de PDFs con Puppeteer. El worker recibe { templateId, params, jobId }. Debe resolver los datasources, renderizar el HTML, generar el PDF y actualizar el GeneratedReport via Prisma. Incluí manejo de timeouts y reintentos."` |
| SSE para broadcasting | `"Implementá un endpoint SSE en Next.js 15 App Router (route.ts) que emita progreso de un job de broadcasting identificado por ID. Los eventos incluyen { type: 'progress', sentCount, failedCount, lastLog }. Usá Redis pub/sub para soportar múltiples instancias."` |
| Validación de parámetros | `"Implementá buildParamsValidator que genere un schema Zod dinámicamente a partir de un array de ParameterDef [pegá la interfaz]. Debe soportar tipos String, Number, Date, Boolean y Enum. Usá .strict() para rechazar campos no declarados."` |

### 24.3 Cuándo dividir en conversaciones separadas

Cada módulo de este brief merece su propia conversación con Claude. Mezclar contexto de PKI con contexto del editor visual hace que las respuestas sean menos precisas. Empezá una conversación nueva cuando:

- Cambiás de módulo técnico (PKI → BullMQ, editor → broadcasting)
- La conversación supera los 20 intercambios y el contexto inicial se pierde
- Encontrás un bug que requiere revisar la arquitectura, no solo el código

> ✅ **Recordá:** Claude puede generar el código estructural de este módulo. Tu trabajo es entender lo que genera, identificar los edge cases que no consideró, conectar las piezas entre sí, y tomar las decisiones de arquitectura que este documento deja abiertas intencionalmente.

---

## 25. Convenciones de UI — PrimeReact, Tailwind y estilos

> Objetivo: que el módulo **no introduzca estilos distintos** a los actuales. Reglas extraídas de `apps/web/src/app/globals.css`, `layout.tsx` y los componentes existentes.

- **Tema PrimeReact:** `lara-light-blue` (importado en `src/app/layout.tsx`). Componentes importados individualmente: `import { Button } from 'primereact/button'`.
- **Orden de capas CSS (crítico)** — en `globals.css`: `@layer theme, base, components, primereact, utilities;` seguido de `@import "tailwindcss";`. `primereact` va **encima de `base`** (para que el Preflight de Tailwind no borre los estilos de PrimeReact) y **debajo de `utilities`** (para que las utilidades Tailwind puedan sobreescribir). `globals.css` se importa **antes** que el CSS de PrimeReact.
- **Tokens de color (CSS custom props):** usar las vars del repo (`--color-primary`, `--color-primary-fg`, `--color-bg`, `--color-fg`, `--color-surface`, `--color-surface-raised`, `--color-border`, `--color-muted`, `--color-danger`, `--color-warning`, `--radius`, `--font-sans`), puenteadas a las de PrimeReact (`--primary-color`, `--surface-*`, `--text-color`). Para valores dinámicos: `style={{ color: 'var(--color-primary)' }}`.
- **Dark mode y temas:** `data-mode="dark"` en `<html>` activa las variantes `dark:` de Tailwind (`@custom-variant dark`). Temas `ocean|forest|sunset` vía `data-theme`; persistencia en localStorage `ga10-theme` / `ga10-mode` (hay script no-flash). No reimplementar theming.
- **Tailwind v4:** sin prefix, sin `!important`. Úsalo para layout (`flex`, `grid`, spacing, responsive). No mezclar otra librería de utilidades.
- **Iconos:** **PrimeIcons** (`className="pi pi-*"` o `icon="pi pi-chart-bar"`). No lucide ni otro set.
- **Componentes PrimeReact directos** (sin design-system paralelo ni wrappers nuevos): `Button`, `Dialog`, `DataTable`, `Dropdown`, `SelectButton`, `Checkbox`, `Calendar`, `Chips`, `InputText/Number/Textarea`, `Splitter/SplitterPanel` (layout del editor), `ProgressSpinner`, `Message`, `Toast`, `Sidebar`, `OverlayPanel`, `TabView`, `ConfirmDialog`.
- **Listas:** componente `src/components/DataBrowser/` (vistas table/card/kanban) — reusarlo para listados de plantillas/generados/suscripciones.
- **Formularios (patrón Modal Forms, obligatorio):** rutas interceptoras + parallel slot `@modal/(.)…/edit/page.tsx` con fallback full-page; shell `ModalFormShell` + `RouteModal` (`src/components/modal/`); cuerpos agnósticos al chrome con `onDone`/`onDirtyChange`; React Hook Form + Zod (nunca `useState` para campos). Existe la skill `convert-form-to-modal`.
- **Toasts:** `src/context/ToastContext.tsx`. **Confirmaciones destructivas:** `ConfirmDialog`.
- **i18n:** todo texto visible vía `useTranslations()` / `getTranslations()`; claves `module.feature.key` en `messages/*.json` (7 idiomas). Skill `add-translation-key` para propagar.

---

## 26. Reconstrucción desde cero y no afectar otros módulos

### 26.1 Inventario de borrado (módulo de reportes actual)

Antes de reconstruir, **eliminar** el módulo existente (verificado en el repo). Crear migración Prisma de `DROP`.

- **Prisma** (`apps/web/prisma/schema.prisma`): `report_template`, `report_execution`, `report_definition`, `report_definition_h`, `report_subreport`. ⛔ **NO tocar `bug_report`.**
- **Server** (`apps/web/src/server/`): `reports/**` (runner, definition.renderer, report-templates, reports.service, reportable-schema, queries/*), `services/report-definition.service.ts`, `ai/prompts/report-designer.ts`.
- **Cliente** (`apps/web/src/`): `components/report-designer/**`, `lib/api/report-designer.ts` *(ver 26.2.1)*, `stories/ReportDesigner.stories.tsx`.
- **Rutas/páginas**: `app/(dashboard)/reports/**`, `app/(dashboard)/reports-builder/**`, `app/api/reports/**` (árbol completo).
- **Colas** (`apps/web/src/server/queues/`): `report.queue.ts`, `report-pdf.queue.ts`, `report-render-definition.queue.ts`, `report-summary.queue.ts`. ⛔ **NO tocar `bug-report-ai.queue.ts`.**
- **Worker jobs** (`apps/worker/src/jobs/`): `report-pdf.job.ts`, `report-render.job.ts`, `report-render-definition.job.ts`, `report-summary.job.ts`. ⛔ **NO tocar `bug-report-ai.job.ts`.**
- **i18n** (`messages/*.json`): claves `report*` del módulo (no las de `bug-report`).

> Borrar en una rama dedicada y correr `pnpm typecheck` + `pnpm test` para que el compilador revele imports colgantes antes de reconstruir.

### 26.2 No afectar otros módulos

El borrado/reconstrucción **no debe romper ni modificar la lógica de otros módulos** (beneficiaries, catalogs, library, dms, address-book, consent, forms, auth). Costuras detectadas:

1. **Form-engine analytics.** `apps/web/src/app/api/form-engine/analytics/[formId]/route.ts` referencia el patrón de datasource/client del report-designer (`apps/web/src/lib/api/report-designer.ts`). **Antes de borrar** ese client lib, verificá si form-engine lo usa en runtime; si sí, preservá/reubicá solo lo necesario. **No degradar form-engine.**
2. **Navegación.** `apps/web/src/components/AppShell/index.tsx` tiene **dos** entradas del módulo: `{ href:'/reports', labelKey:'reports', icon:'pi pi-chart-bar' }` y `{ href:'/reports-builder', labelKey:'reportDesigner', icon:'pi pi-palette' }`. Actualizá esas entradas a las rutas nuevas; no quites ni alteres otras.
3. **Colisión de nombres.** `bug_report` (modelo) y `bug-report-ai` (cola/job) **no** son de este módulo: quedan intactos.
4. **Cambios permitidos en otros módulos = solo aditivos:** el `<ReportButton>` en páginas de beneficiarios (§27); **agregar** modelos Prisma, tuplas Casbin en `seed.ts`, claves i18n; **actualizar** las 2 entradas de navegación. Si la reconstrucción "necesita" tocar la lógica de otro módulo para encajar, replanteá el diseño en su lugar.

---

## 27. Reportes de ejemplo en la sección de beneficiarios

Modelo real `beneficiary` (`apps/web/prisma/schema.prisma`). Campos: `firstName`, `lastName`, `email`, `username`, `genderCt`, `gradeLevel`, `cityCt`, `teacherCt`, `birthDate`, `photo`, `status`, `officeId`, `createdAt`; relaciones `office`, `personAccount`, `formAssignments`. **No existe modelo de pagos** (por eso no hay certificado de pago).

**Reglas comunes:** cada datasource es una **query whitelisted** server-side (§7), filtrada por el scope de oficina del usuario (`resolveOfficeScope`, §14.2); permiso base `report:*` `read`; textos vía claves i18n `reports.examples.*` en los 7 idiomas; invocación con `<ReportButton>`/`useReport` (§9) — el botón es un cambio **aditivo** en las páginas de beneficiarios (§26.2).

### 27.1 Ficha individual del beneficiario — `reportId: ficha-beneficiario`
- **Query nueva** `beneficiary-detail` (param `beneficiaryId`; office-scoped): identidad + demografía (`genderCt`, `gradeLevel`, `cityCt`, `teacherCt`) + `birthDate` + `photo` + `office.name` + `formAssignments`.
- **Params + Zod:** `{ beneficiaryId: z.string() }` (`buildParamsValidator`).
- **Canvas:** `image` (foto), `text` con interpolación (`"{{firstName}} {{lastName}}"`), `table` de asignaciones, `page-number`.
- **Engine:** `frontend` (`@react-pdf`) — una página.
- **Invocación (detalle del beneficiario):**
  ```tsx
  <ReportButton reportId="ficha-beneficiario" params={{ beneficiarioId: id }}
    label={t('reports.examples.factSheet.action')} output="pdf" />
  ```

### 27.2 Listado por oficina (roster) — `reportId: roster-beneficiarios-oficina`
- **Query** `beneficiary-list` (rehecha) con filtro `officeId`, `groupBy: office`, `showTotals`.
- **Params:** `{ officeId?: string, status?: 'active'|'inactive'|'all' }`.
- **Canvas:** `table` (nombre / email / género / ciudad / estado) + banda summary con KPI total + `page-header/footer`.
- **Engine:** `auto` (→ backend si >500 filas).
- **Invocación (toolbar del listado):**
  ```tsx
  <ReportButton reportId="roster-beneficiarios-oficina"
    params={{ officeId: selectedOfficeId, status: 'active' }} output="pdf" />
  ```

### 27.3 Constancia con QR + firma — `reportId: constancia-beneficiario`
- Single beneficiary; `requiresSignature: true` → **backend engine + PKI signer** (§8).
- **Query** `beneficiary-detail` (igual que 27.1) + variables de sistema `{{reportHash}}`, `{{verifyUrl}}`.
- **Canvas:** `text` (cuerpo), `qr` ligado a `{{verifyUrl}}/{{reportHash}}`, `signature` (lo completa el PKI signer), `page-number`. Ejercita el verificador público `/verify/[hash]`.
- **Permiso:** `report:*` read + `report:pki`.
- **Invocación (detalle del beneficiario):**
  ```tsx
  <ReportButton reportId="constancia-beneficiario" params={{ beneficiarioId: id }}
    label={t('reports.examples.certificate.action')} output="pdf" />
  ```

> Estos 3 pueden sembrarse como plantillas predefinidas (equivalente al `REPORT_TEMPLATES` que se elimina) para que aparezcan listas en el módulo reconstruido.

---

*Brief técnico — Módulo de Reportes Inteligente · versión refinada para gallium-10 (basada en `tmp/brief_modulo_reportes.md`).*
