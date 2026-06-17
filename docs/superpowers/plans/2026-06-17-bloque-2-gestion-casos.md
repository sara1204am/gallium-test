# Bloque 2 — Gestión de casos sobre beneficiarios — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Migrar la gestión de casos del legacy Casper sobre el módulo beneficiarios de gallium: inscripciones en centro (enrollment), notas por inscripción, ciclo de vida del caso (cerrar con precondiciones / reabrir / archivar), búsqueda rápida y engagement/pathways.

**Architecture:** Sub-recursos del beneficiario. Modelos Prisma nuevos (`center_enrollment`, `enrollment_note`, `pathway`, `engagement`) + campos de estado de caso en `beneficiary`. Servicios funcionales con ACL `beneficiary:*` (+ `pathway:*` para el catálogo) y `resolveOfficeScope`. Route handlers `withAuth` anidados bajo `/api/beneficiaries/[id]/*`. Tests Vitest mock. UI: pestañas nuevas en el detalle del beneficiario + acciones de ciclo de vida + admin de pathways (mirror del catálogo del Bloque 1).

**Base branch:** `feat/legacy-casper-migration` (worktree). Depende del Bloque 1 (centers) ✅.

**Spec:** `docs/superpowers/specs/2026-06-17-migracion-legacy-casper-design.md` (ítems 4, 5, 6, 7, 8).

## Decisiones de adaptación (locked)

1. **Estado de caso separado de `status`**: `beneficiary.status` es el ciclo de vida del portal (active/suspended/…). Añado `caseStatus` (open/closed/archived) + sellos `caseClosedAt/By/Reason`, `caseArchivedAt/By`. No tocar `status`.
2. **Notas de caso = modelo nuevo `enrollment_note`** (no extender `beneficiary_note`, que es sticky-notes con geometría). Las notas se atan a una inscripción; "por caso" = unión de notas de las inscripciones del beneficiario.
3. **Precondiciones de cierre**: el legacy validaba (a) formularios borrador, (b) docs requeridos faltantes, (c) inscripciones activas. Docs requeridos es Bloque 3 → implemento (a) + (c) ahora; (b) queda como precondición desactivada (flag `requiredDocsCheck=false`), documentada.
4. **Pathways**: catálogo simple (mirror `center` del Bloque 1) + `engagement` (suscripción beneficiario↔pathway). ACL `pathway:*` para el catálogo; engagement bajo `beneficiary:*`.
5. **Scoping**: todo sub-recurso valida el beneficiario con `resolveOfficeScope(ctx,'beneficiary:*')` (IDOR).

## File Structure (resumen)

- Prisma: +4 modelos + campos en `beneficiary` (+ back-relations en `center`).
- `http/schemas/case.ts` (enrollment, engagement, note, close).
- repos: `center-enrollment.repository.ts`, `engagement.repository.ts`, `enrollment-note.repository.ts`, `pathway.repository.ts`.
- services (+tests): `center-enrollment.service.ts`, `enrollment-note.service.ts`, `beneficiary-case.service.ts`, `beneficiary-search.service.ts`, `engagement.service.ts`, `pathway.service.ts`.
- routes: `/api/beneficiaries/[id]/enrollments` (+`/[enrollmentId]`, +`/[enrollmentId]/notes`, +`/notes/[noteId]`), `/api/beneficiaries/[id]/case/*`, `/api/beneficiaries/search`, `/api/beneficiaries/[id]/engagements` (+`/[engagementId]`), `/api/admin/pathways` (+`/[id]`).
- UI: tabs `EnrollmentsTab`, `PathwaysTab` en `(dashboard)/beneficiaries/[id]/`; acciones de caso; `(dashboard)/admin/pathways` (mirror centers).
- Casbin: `pathway:*` policies (admin/editor) en seed.ts + script idempotente.
- i18n: `case.*`, `organization.pathways.*`, nav `items.pathways`.

## Tasks

### Task 1 — Prisma: campos de caso + 4 modelos + migración
Añadir a `beneficiary`: `caseStatus String? @default("open") @map("case_status") @db.VarChar(20)`, `caseClosedAt/By/Reason`, `caseArchivedAt/By`, y relaciones `enrollments center_enrollment[]`, `engagements engagement[]`. Añadir a `center`: `enrollments center_enrollment[]`. Crear `center_enrollment`, `enrollment_note`, `pathway`, `engagement` (ver Step de implementación). Migración: `pnpm --filter @ga10/web prisma:migrate --name case_mgmt_enrollment_engagement`.

### Task 2 — Zod schemas (`http/schemas/case.ts`)
enrollmentCreate {centerId, recommendedBy?, notes?}, enrollmentUpdate {recommendedBy?, notes?}, enrollmentClose {reason?}, caseClose {reason?}, caseAction {reason?}, noteCreate {body}, noteUpdate {body}, engagementCreate {pathwayId, notes?}, engagementClose {status?, notes?}, search {q, limit}.

### Task 3 — center_enrollment vertical (repo + service + tests + routes)
enroll (valida centro activo + pertenece a la oficina del beneficiario; idempotente si hay open), list (open primero), close, reenroll, updateMetadata. Routes bajo `/api/beneficiaries/[id]/enrollments`.

### Task 4 — enrollment_note vertical
create/list-by-enrollment/list-by-case/update/soft-delete. Routes `/enrollments/[enrollmentId]/notes` + `/notes/[noteId]`.

### Task 5 — beneficiary-case (lifecycle) + tests + routes
close-preconditions (forms borrador + inscripciones activas), close, reopen, archive, unarchive. Routes `/api/beneficiaries/[id]/case/*`.

### Task 6 — beneficiary-search + route
Búsqueda por caseCode/nombre acotada a oficina, top-N. Route `/api/beneficiaries/search`.

### Task 7 — pathway catalog (mirror center) + engagement vertical
pathway CRUD (admin) + engagement subscribe/close/list. Routes `/api/admin/pathways/*` y `/api/beneficiaries/[id]/engagements/*`.

### Task 8 — Casbin (`pathway:*`) + nav + i18n
seed.ts + script idempotente; nav `pathways`; claves i18n.

### Task 9 — UI: tabs + acciones + admin pathways
EnrollmentsTab, PathwaysTab en detalle; acciones cerrar/reabrir/archivar; `/admin/pathways` lista+detalle (mirror centers).

### Verificación
typecheck 0, tests verdes, build compila, smoke DB del enrollment+lifecycle.
