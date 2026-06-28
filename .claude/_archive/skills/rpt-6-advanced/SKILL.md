---
description: "[RPT-EPIC] Características avanzadas: marketplace de plantillas, historial de generados, reconocimiento IA Vision, panel PKI y monitor de cola. Lee .claude/reports-epic/phase-6-advanced.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-6-advanced — Marketplace, Historial, IA y Monitor

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-6-advanced.md`

## Inputs

- Fases 2, 3, 4 y 5 completadas.

## Steps

1. **Marketplace service** — `server/services/marketplace.service.ts`:
   - `publishTemplate(id)` — cambia status a `'published'`
   - `importTemplate(id, userId)` — crea copia independiente con nuevo ownerId
   - `listPublished(filters)` — lista con categoría/tags/engine
   - `deprecateTemplate(id)` — cambia status a `'deprecated'`
   - Detectar datasources internos en la plantilla importada → marcar para reconfiguración

2. **Marketplace UI** — `components/reports/marketplace/`:
   - `MarketplaceGrid.tsx` — reusar `DataBrowser` del repo en vista card
   - `MarketplaceCard.tsx` — thumbnail (placeholder por categoría), nombre, tags, acciones
   - `MarketplaceFilters.tsx` — PrimeReact Dropdown, Chips para tags
   - `DatasourceSetupDialog.tsx` — Dialog post-importación para datasources internos

3. **Historial** — `app/(dashboard)/reports/generated/page.tsx`:
   - Reusar `DataBrowser` del repo
   - Filtros: template, status, engine, rango fechas
   - Acciones por fila: descargar (presigned URL), QR (si tiene hash), duplicar params
   - Badge "Local" para `isLocal=true`

4. **IA — Reconocimiento** (usar skill `add-ai-capability`):
   - `server/reports/ai/template-recognizer.ts` — llama a `policy.ts` del repo
   - `server/ai/prompts/report-recognizer.ts` — prompt con instrucciones de reconocimiento
   - `app/api/reports/ai/recognize-template/route.ts` — POST multipart + rate limit 10/usuario/hora
   - UI: uploader + preview + indicador de confianza por sección (badge verde/amarillo/rojo)

5. **Panel PKI** — `app/(dashboard)/reports/admin/pki/page.tsx`:
   - Estado de la CA (active/uninitialized), botón "Inicializar PKI"
   - DataTable de UserCertificate activos
   - DataTable de RevokedCertificate
   - Audit log de SignatureAuditLog
   - Permiso: `report:pki admin`

6. **Monitor de cola** — `app/(dashboard)/reports/admin/monitor/page.tsx`:
   - Llamar a `GET /api/reports/admin/metrics`
   - 4 KPI cards + gráfico throughput 24h (chart.js, NO recharts)
   - Link destacado al bull-board existente en `/admin/queues`
   - NO instalar nuevo dashboard — extender el existente

## Rules

- `ai-service.md`: usar `policy.ts` del repo, NO llamar anthropic directo; registrar en `ai_prompt_log`
- `security.md`: rate limit en recognize-template; validar MIME type del archivo subido
- Marketplace importación: SIEMPRE copia independiente, NUNCA referencia a la original
- Monitor: extender `/admin/queues`, NO reemplazar
- `auth-acl.md`: PKI panel → `report:pki admin`; monitor → `admin`

## Validation

```bash
pnpm typecheck

# Manual:
# 1. Publicar plantilla → aparece en /reports/marketplace
# 2. Importar → nueva plantilla con ID diferente en mis plantillas
# 3. Subir imagen → /api/reports/ai/recognize-template → canvasJson parcial con confianza
# 4. /reports/generated → lista reportes del usuario con acciones
# 5. /reports/admin/monitor → métricas sin romper /admin/queues
# 6. /reports/admin/pki → tabla de certificados
```
