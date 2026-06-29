---
description: "[RPT-EPIC] Data layer: datasource whitelist, validación Zod dinámica, Report as API, API Keys y reportes públicos. Lee .claude/reports-epic/phase-4-data.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-4-data — Data Layer, Report as API y Reportes Públicos

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-4-data.md`

## Inputs

- Fase 2 completada (engines disponibles). Fase 1 (schema Prisma).

## Steps

1. **Query whitelist** — `apps/web/src/server/reports/queries/index.ts`:
   ```typescript
   export type QueryFn = (params: Record<string, unknown>, userId: string) => Promise<unknown[]>;
   export const whitelistedQueries: Record<string, QueryFn> = {};
   ```
   Las queries concretas se agregan en Fase 7.

2. **Datasource resolver** — `server/reports/datasource-resolver.ts`:
   - Tipo `internal`: busca en `whitelistedQueries` por `config.queryName`
   - Tipo `rest`: fetch con validación anti-SSRF (bloquear localhost, IPs privadas, 169.254.x.x)
   - Tipo `static`: retorna directamente `config.data`
   - Inyectar variables de sistema antes de resolver
   
   **Anti-SSRF obligatorio** — 6 regex para bloquear redes privadas.

3. **Params validator** — `server/reports/params-validator.ts`:
   - `buildParamsValidator(paramDefs)` → schema Zod dinámico
   - `.strict()` para rechazar campos no declarados

4. **API Key service** — `server/services/report-api-key.service.ts`:
   - Crear: hash con `bcryptjs` cost 12; mostrar la key completa UNA SOLA VEZ
   - Verificar: extraer prefix → buscar en DB → bcrypt.compare
   - Revocación: soft delete

5. **Endpoints Report as API** (usar skill `add-api-endpoint` para cada uno):
   - `GET /api/v1/reports/[slug]` — genera y devuelve PDF (stream)
   - `GET /api/v1/reports/[slug]/meta` — schema del reporte
   - `POST /api/v1/reports/[slug]/async` — encola y devuelve `{ jobId }`
   - `GET /api/v1/reports/[slug]/preview` — HTML preview
   - `GET/POST /api/reports/api-keys` — gestión de API Keys
   - `DELETE /api/reports/api-keys/[id]` — revocar key

6. **Reportes públicos** — `app/public-reports/[slug]/page.tsx`:
   - Bypass de auth middleware
   - Rate limit por IP (Redis + `rate-limiter-flexible`)
   - Límite global `MAX_PUBLIC_REPORTS_PER_HOUR`
   - Watermark si `publicConfig.showWatermark === true`
   - Siempre backend engine con cuenta de servicio

7. **UI Data Builder** — `components/reports/data-builder/`:
   - `DatasourceManager.tsx` — CRUD de datasources del template
   - `DatasourceEditor.tsx` — form por tipo (REST/internal/static)
   - `ParamsEditor.tsx` — definición de parámetros
   - Patrón Modal Forms (skill `convert-form-to-modal`)

8. **Rate limiting** (aplicar a estos endpoints):
   - `POST /api/reports/generate`: 60/usuario/hora
   - `POST /api/reports/broadcasting/start`: 5/usuario/hora
   - `POST /api/reports/ai/recognize-template`: 10/usuario/hora
   - `/public-reports/[slug]`: 10/IP/hora + límite global

## Rules

- `security.md`: anti-SSRF obligatorio en datasources REST; bcryptjs cost 12 para API Keys
- `server-layer.md`: datasource-resolver SOLO en `src/server/reports/`
- `auth-acl.md`: `/api/v1/reports/*` usan API Key propia (no JWT); `/public-reports/` sin auth
- NUNCA construir SQL dinámico desde params del cliente — solo queries whitelisted

## Validation

```bash
pnpm typecheck

# Manual:
# 1. Crear template con slug "test-report" y params { id: String(required) }
# 2. Crear API Key con allowedSlugs: ["test-report"]
# 3. curl /api/v1/reports/test-report -H "X-API-Key: sk_..." → 200 PDF
# 4. Sin API Key → 401
# 5. Slug no permitido → 403
```
