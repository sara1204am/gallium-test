<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 4 — Data Layer + Report as API -->

# Fase 4 — Data Layer, Report as API y Reportes Públicos

> **Riesgo:** 🟡 MEDIO — Múltiples endpoints y validaciones de seguridad críticas.
> **Skill:** `/rpt-4-data`
> **Prerequisito:** Fase 2 completada (engines disponibles). Fase 1 (schema Prisma).
> **Gate de salida:** `GET /api/v1/reports/[slug]` retorna 200 con parámetros válidos.

---

## Objetivo

Implementar el sistema de datasources, el query whitelist server-side, la validación dinámica de parámetros con Zod, los endpoints "Report as API" y el sistema de reportes públicos sin autenticación.

---

## Contenido extraído del brief

### §7 — Data Builder y sistema de parámetros

#### §7.1 — Tipos de datasource

```typescript
// packages/shared/src/types/reports.ts — extender los tipos de Fase 1

interface Datasource {
  id: string;
  name: string;
  type: "rest" | "graphql" | "sql" | "static" | "internal";
  config: DatasourceConfig;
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

**⚠️ Whitelist de queries (seguridad crítica):**
Las queries SQL/internas NO se construyen libremente desde el cliente. Se registran como funciones pre-aprobadas server-side. Es la defensa principal contra inyección/exfiltración. Combinar con anti-SSRF en datasources REST.

**Implementar:**
- `apps/web/src/server/reports/queries/index.ts` — registro de queries whitelisted
- Cada query: función `(params: Record<string, unknown>, userId: string) => Promise<unknown[]>`
- La query recibe userId para aplicar scope de oficina automáticamente

#### §7.2 — Variables de sistema inyectadas

| Variable | Tipo | Descripción |
|---|---|---|
| `{{currentUser.*}}` | Object | Usuario que generó (de sesión) |
| `{{currentDate}}` | Date | Fecha y hora de generación |
| `{{reportId}}` | String | ID del GeneratedReport |
| `{{reportHash}}` | String | SHA-256 del PDF |
| `{{verifyUrl}}` | String | `process.env.REPORT_VERIFY_BASE_URL` |
| `{{page}}` | Number | Página actual |
| `{{totalPages}}` | Number | Total páginas |

#### §7.4 — Validación dinámica de parámetros (Zod)

```typescript
// apps/web/src/server/reports/params-validator.ts

import { z } from 'zod';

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

### §10 — Report as API

#### §10.1 — Endpoints generados

| Método | Path | Comportamiento |
|---|---|---|
| `GET` | `/api/v1/reports/[slug]` | Genera y devuelve PDF (stream) |
| `GET` | `/api/v1/reports/[slug]/meta` | Parámetros, versión y esquema JSON |
| `POST` | `/api/v1/reports/[slug]/async` | Encola generación, devuelve `{ jobId }` |
| `GET` | `/api/v1/reports/[slug]/preview` | HTML renderizado, sin descarga |

#### §10.3 — Autenticación con API Key

- Almacenar solo el hash de la key (bcryptjs, ya instalado, cost 12)
- Nunca en texto plano; al crearla se muestra una sola vez
- Rate limiting por key con `rate-limiter-flexible` + Redis
- Permisos específicos: campo `allowedSlugs` en `ReportApiKey`

```typescript
// Patrón de verificación de API Key:
// 1. Extraer de header X-API-Key
// 2. Buscar ReportApiKey por prefix (primeros 10 chars)
// 3. bcrypt.compare(fullKey, storedHash)
// 4. Verificar allowedSlugs incluye el slug solicitado
// 5. Verificar no expirada
// 6. Actualizar lastUsedAt
```

### §13 — Reportes públicos

#### §13.1 — Configuración de acceso público

```typescript
interface PublicReportConfig {
  isPublic: boolean;
  publicSlug: string;
  paramsLocked: boolean;      // Si true, params fijos del template
  showWatermark: boolean;     // Agrega "Copia no oficial"
  requireCaptcha: boolean;
  rateLimitPerIp: number;     // Generaciones/IP/hora
  globalRateLimit: number;    // Límite total entre todos los IPs/hora
  expiresAt?: Date;
  hiddenFields: string[];     // IDs de elementos que no se renderizan en público
}
```

#### §13.2 — Middleware de acceso

- `/public-reports/[slug]` bypasea el middleware de auth principal
- Rate limiter por IP con Redis (obligatorio)
- Límite global: `MAX_PUBLIC_REPORTS_PER_HOUR` (env var)
- Siempre usa backend engine con cuenta de servicio

### §22 — Rate limiting por endpoint

| Endpoint | Límite |
|---|---|
| `POST /api/reports/generate` | 60 por usuario por hora |
| `POST /api/reports/broadcasting/start` | 5 por usuario por hora |
| `GET /api/v1/reports/[slug]` (API Key) | Configurable por key |
| `/public-reports/[slug]` | 10 por IP/hora + límite global |
| `POST /api/reports/ai/recognize-template` | 10 por usuario por hora |

---

## Estructura de archivos

```
apps/web/src/server/reports/
  queries/
    index.ts                    ← Registro de queries whitelisted
    beneficiary-detail.ts       ← Query para ficha beneficiario (Fase 7)
    beneficiary-list.ts         ← Query para roster (Fase 7)
  datasource-resolver.ts        ← Resuelve datasources de un template
  params-validator.ts           ← buildParamsValidator (Zod dinámico)

apps/web/src/server/
  services/
    report-api-key.service.ts   ← CRUD de API Keys

apps/web/src/app/api/reports/
  generate/route.ts             ← POST: encola job (ya en Fase 2, implementar bien)
  status/[jobId]/route.ts       ← GET: estado del job
  download/[jobId]/route.ts     ← GET: presigned URL
  v1/[slug]/route.ts            ← GET: Report as API sync
  v1/[slug]/meta/route.ts       ← GET: schema del reporte
  v1/[slug]/async/route.ts      ← POST: Report as API async
  v1/[slug]/preview/route.ts    ← GET: HTML preview
  api-keys/route.ts             ← GET/POST: gestión de API keys
  api-keys/[id]/route.ts        ← DELETE: revocar key

apps/web/src/app/(dashboard)/reports/
  admin/
    api-keys/page.tsx           ← Panel de gestión de API Keys (admin)

apps/web/src/app/public-reports/[slug]/
  page.tsx                      ← Reporte público sin auth
```

---

## UI: Data Builder

```
apps/web/src/components/reports/data-builder/
  DatasourceManager.tsx         ← Lista y CRUD de datasources del template
  DatasourceEditor.tsx          ← Form de configuración por tipo (REST/SQL/static)
  ParamsEditor.tsx              ← Definición de parámetros del template
  TransformEditor.tsx           ← Pipeline de transformación de datos
  QueryPreview.tsx              ← Preview de datos del datasource con parámetros de prueba
```

El Data Builder aparece en el editor canvas como un panel lateral o dialog. Sigue el patrón Modal Forms del repo (`convert-form-to-modal` skill).

---

## Pasos de ejecución

### 1. Query whitelist + datasource resolver

```typescript
// apps/web/src/server/reports/queries/index.ts
// Registro tipado de queries whitelisted
export type QueryFn = (params: Record<string, unknown>, userId: string) => Promise<unknown[]>;
export const whitelistedQueries: Record<string, QueryFn> = {
  // Se pobla en Fase 7 con las queries de beneficiarios
};
```

### 2. Datasource resolver

En `datasource-resolver.ts`:
- Para tipo `internal`: busca en `whitelistedQueries` por `config.queryName`
- Para tipo `rest`: fetch con validación anti-SSRF (rechazar localhost, IPs privadas, 169.254.x.x)
- Para tipo `static`: retorna directamente `config.data`
- Inyecta variables de sistema antes de resolver

**Anti-SSRF para datasources REST:**
```typescript
const BLOCKED_PATTERNS = [
  /^https?:\/\/localhost/i,
  /^https?:\/\/127\./,
  /^https?:\/\/169\.254\./,
  /^https?:\/\/10\./,
  /^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./,
  /^https?:\/\/192\.168\./,
];

function validateDatasourceUrl(url: string): void {
  if (BLOCKED_PATTERNS.some(p => p.test(url))) {
    throw new ForbiddenError('Datasource URL apunta a red privada');
  }
}
```

### 3. API routes: Report as API

`/api/v1/reports/[slug]/route.ts`:
1. Verificar `X-API-Key` header
2. `bcrypt.compare` contra `ReportApiKey.keyHash`
3. Verificar `allowedSlugs`, rate limit por key
4. Cargar `ReportTemplate` por slug
5. Validar params con `buildParamsValidator`
6. Seleccionar engine, resolver datasources
7. Generar PDF → stream de respuesta (`Content-Type: application/pdf`)

### 4. Panel de API Keys (admin)

Usar skill `new-page` + patrón Modal Forms para CRUD de API Keys:
- Lista con prefix, nombre, allowedSlugs, lastUsedAt, expiresAt
- Crear: muestra la key completa UNA SOLA VEZ en un dialog
- Revocar: soft delete en `ReportApiKey`

### 5. Reportes públicos

`/public-reports/[slug]/page.tsx`:
- Verificar `publicConfig.isPublic === true`
- Rate limiter por IP (Redis, `rate-limiter-flexible`)
- Verificar límite global (`MAX_PUBLIC_REPORTS_PER_HOUR`)
- Si `paramsLocked`: usar params del template
- Siempre backend engine + cuenta de servicio
- Si `showWatermark`: overlay de "Copia no oficial" en el PDF

---

## Reglas críticas

- `security.md`: anti-SSRF obligatorio en datasources REST; bcrypt cost 12 para API Keys
- `server-layer.md`: `datasource-resolver.ts` solo en `src/server/reports/`
- `auth-acl.md`: endpoints `/api/v1/reports/*` usan API Key propia (no JWT); `/public-reports/` sin auth
- Nunca construir SQL dinámico desde parámetros del cliente — solo queries whitelisted

---

## Gate de salida

```bash
pnpm typecheck

# Test manual:
# 1. Crear template con slug "test-report" y parámetros { id: String(required) }
# 2. Crear API Key con allowedSlugs: ["test-report"]
# 3. curl /api/v1/reports/test-report -H "X-API-Key: sk_..." -d "id=123" → 200 PDF
# 4. curl sin API Key → 401
# 5. curl con slug no permitido → 403
# 6. curl /public-reports/[slug] (si el template tiene publicConfig.isPublic=true) → 200
```
