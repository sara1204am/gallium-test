# Bloque 3 — Documentos requeridos + Registro de horas — Plan

**Goal:** Migrar (a) documentos requeridos por centro/servicio + vista por beneficiario con estado de subida + admin de tipos de documento; (b) eventos de actividad / registro de horas (incl. sesión grupal, resúmenes, detección de duplicados) y UI de log-hours.

**Base:** `feat/legacy-casper-migration`. Depende de Bloques 1 (center/service/activity) y 2 (center_enrollment) ✅.

## Decisiones de adaptación
1. **Doc-type = `dms_def`** (modelo existente: id/name/description/softDelete). No tabla nueva.
2. Join tables `center_required_doc` / `service_required_doc` (mirror org-link: sortOrder, status, attach idempotente con undelete).
3. **Docs requeridos por beneficiario** = unión de los dms_def requeridos por (centros de inscripciones abiertas) + (servicios de esos centros), con estado: `uploaded` si existe `dms` (model='beneficiary', modelId=benId, dmsDefId=def, softDelete false) o `missing`.
4. **Precondición de cierre de caso**: ahora incluye `missingRequiredDocs` (completa el deferred del Bloque 2). Sigue contando inscripciones activas.
5. `activity_event`: beneficiaryId, activityId (rel), centerId/serviceId/sessionId/specialistId (plain), hours (Decimal), hoursKind (direct|indirect), eventDate, notes, createdBy, soft-delete. Batch grupal = mismo sessionId. Duplicados: misma actividad/beneficiario ±30min y ±0.25h.

## Tasks
1. Prisma: `center_required_doc`, `service_required_doc`, `activity_event` + back-relations (center, service, dms_def, beneficiary, activity). Migración.
2. doc-type vertical (CRUD dms_def) — admin.
3. required-doc vertical (attach/list/toggle/reorder a center|service) + `requiredDocsByBeneficiary`.
4. Actualizar beneficiary-case precondiciones con missingRequiredDocs.
5. activity-event vertical (log single + batch, list by beneficiary/center, hoursSummary, findSimilar) + tests.
6. Rutas: /api/admin/doc-types, /api/admin/{centers,services}/[id]/required-docs, /api/beneficiaries/[id]/required-docs, /api/beneficiaries/[id]/activity-events (+ /summary, /similar).
7. Casbin (doc-type bajo center/service admin; activity-event bajo beneficiary), nav (doc-types), i18n.
8. UI: RequiredDocsTab + HoursTab en beneficiario; doc-types admin page; required-docs en detalle de center/service.

## Verificación: typecheck 0, tests verdes, build compila, smoke DB.
