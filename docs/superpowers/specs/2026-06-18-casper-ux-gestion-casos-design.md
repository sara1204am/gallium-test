# Casper → gallium · Sub-proyecto A+B: UX de gestión de casos + campos de caso

**Fecha:** 2026-06-18
**Rama de trabajo:** `feat/casper-review` (decisión de Abel)
**Predecesor:** `docs/superpowers/specs/2026-06-17-migracion-legacy-casper-design.md` (Bloques 1–4, ya implementados y mergeados a `dev` vía PR #19)

## Contexto

La migración Casper (zn45) → gallium movió **modelos + backend + tabs** (Bloques 1–4: centros/servicios/actividades, `center_enrollment`, `pathway`/`engagement`, `activity_event`, donaciones, required-docs, ciclo de caso). Pero la **UI de gestión de casos quedó en stubs**: los tabs Enrollments/Hours/Pathways/Donations piden ids crudos en `<input type=text>` en vez de pickers, y faltan piezas centrales del workspace del beneficiario.

Revisión vía Playwright + contraste con el código fuente legacy (`/home/abel/tutator-dev/casper/casper-zn45`) confirmó los gaps. Este spec cubre el **primer sub-proyecto (A+B)** de la lista priorizada; C (workflow de forms), D (Outcomes) y E (dashboards/reportes) quedan como roadmap en spec posteriores.

## Convención (igual que el spec predecesor)

**Paridad funcional con Casper, implementación 100% nativa de gallium.** Se copia el comportamiento/reglas, no el código Angular ni el diseño. Se reusa: design system de gallium, patrón Modal Forms (`src/components/modal/{RouteModal,ModalFormShell,FormPageShell}.tsx`), catálogos (`catalog`/`catalog_item` + `catalog.service.ts` + `/admin/catalogs`), ACL (`src/server/auth/acl.ts` + `assertBeneficiaryAccess`), Prisma + servicios/route-handlers, y el bus WS (`catalog:changed`). Donde el comportamiento de Casper choque con un patrón de gallium, gana gallium.

## Alcance de este spec (A+B)

**Incluye:**
1. **Campos de caso (B)** en `beneficiary`: `caseType`, `caseCode` (generado), `assignedWorkerId` (FK user), `referralDate`.
2. **Picker de inscripción a centro** (reemplaza input crudo `centerId`): modal con selector de centro + motivo + recommended-by + notas.
3. **Workspace por-centro**: un tab dinámico por inscripción (chips de servicios del centro, metadata de inscripción, "Close enrollment", feed unificado de actividades/notas/forms del centro, "+ Add").
4. **Diálogo rico de registro de actividad/horas (paridad completa)**: cascada beneficiario→centro→actividad, directo/indirecto, **multi-especialista** (junction nueva), `deliveryMode`/`locationDetail`, sesiones grupales (`sessionId`), detección de duplicados (find-similar). Reusable desde header "Log hours", "+ Add" por-centro, y la página global.
5. **Página global Log hours**: registro cross-beneficiario (fecha/kind/beneficiario/actividad/centro/horas/caseworker) en nav.
6. **Tab People/contactos**: modelo nuevo `beneficiary_contact` + tab + modal upsert; primary contact se muestra en Summary.
7. **Feed de actividad en Summary**: timeline unificado (inscripciones, actividades, donaciones, notas, ciclo de caso) reusando la infra de history.
8. **Pickers** para Donations (item-by-catalog, multi-línea) y Pathways (pathway picker) — eliminan los ids crudos restantes.

**Fuera de alcance (roadmap posterior):** workflow de aprobación de forms (`formStatus` Draft→PendingApproval→Final) = sub-proyecto C; Outcomes/medición/indicadores/risk = D; dashboards + 11 reportes = E. DocuSeal/firma excluido (decisión previa).

## Modelo de datos — deltas (una sola migración Prisma)

Archivo: `apps/web/prisma/schema.prisma`. Convenciones de `.claude/rules/prisma.md` (snake_case `@map`, uuid VarChar(50), `softDelete`, `updatedAt: Float` epoch ms donde aplique al patrón existente).

**`beneficiary`** (≈línea 932) — añadir:
- `caseType String? @map("case_type") @db.VarChar(50)` — código de catálogo `case_type`.
- `caseCode String? @unique @map("case_code") @db.VarChar(30)` — generado `FOC-<officeCode>-<seq>`.
- `assignedWorkerId String? @map("assigned_worker_id") @db.VarChar(50)` + relación a `user` (`onDelete: SetNull`).
- `referralDate DateTime? @map("referral_date")`.
- Se conserva `teacherCt` (free-text) tal cual; `assignedWorkerId` es el caseworker estructurado (informativo, NO exclusivo — regla App-008 del legacy: cualquier Editor de la oficina del caso puede ver/editar).

**`center_enrollment`** (≈línea 3500) — añadir:
- `enrollmentReasonCode String? @map("enrollment_reason_code") @db.VarChar(50)` — catálogo `enrollment_reason`.
- `closureReasonCode String? @map("closure_reason_code") @db.VarChar(50)` — catálogo `closure_reason`.
- (ya existen `recommendedBy`, `notes`, `closeReason`; se mantienen).

**`activity_event`** (≈línea 3623) — añadir:
- `deliveryMode String? @map("delivery_mode") @db.VarChar(40)` — `on_site|home_visit|kindergarten|school|medical|phone|online`.
- `locationDetail String? @map("location_detail") @db.VarChar(200)`.
- (ya existen `sessionId`, `specialistId`, `hoursKind`; `specialistId` se conserva por compat = creador).

**`activity_event_specialist`** (NUEVO, junction multi-especialista) — espejo de `casper_activity_event_specialist`:
- `id`, `activityEventId` (FK cascade), `userId`, `isCreator Boolean @default(false)`, `createdAt`, `softDelete`.
- Regla: exactamente un `isCreator=true` por evento (el que loguea). El resto, participantes. Índice único `(activityEventId, userId)`.

**`beneficiary_contact`** (NUEVO, = `casper_person`):
- `id`, `beneficiaryId` (FK cascade), `firstName` (VarChar 100), `lastName` (VarChar 100), `relationship` (VarChar 50, código de catálogo `contact_relationship`), `primaryContact Boolean @default(false)`, `phone?` (VarChar 50), `email?` (VarChar 100), `notes? Text`, `createdAt`, `updatedAt`, `softDelete`, `createdBy`.
- Regla: a lo sumo un `primaryContact=true` por beneficiario (enforce en servicio; al marcar uno se desmarca el anterior).

**Backfill en la misma migración:**
- `caseCode` para los 25 beneficiarios seed existentes (`FOC-<officeCode>-<seq>` por oficina).
- Migrar `activity_event.specialistId` existente → fila `activity_event_specialist` con `isCreator=true`.

**Generación de `caseCode`:** secuencia por oficina. Si `office` no tiene un campo `code` corto, añadirlo (o derivar de un mapeo). El número es `max(seq de la oficina)+1` con cero-padding (4 dígitos). Generado en `createBeneficiaryService` dentro de transacción (lock por oficina para evitar colisiones).

## Catálogos nuevos (seed idempotente)

Vía el sistema `catalog`/`catalog_item` existente (`catalog.service.ts`, admin en `/admin/catalogs`). Seed en `prisma/seed*.ts`, scope `global`, i18n en/es:
- `case_type`: Standard Services, Foster Care, Family Support, Adoption, Residential, Crisis Intervention.
- `enrollment_reason`: New referral, Re-enrollment, Transfer, Other.
- `closure_reason`: Goal achieved, Relocated, Withdrew, Aged out, Other.
- `contact_relationship`: mother, father, guardian, grandmother, grandfather, sibling, other-relative, teacher, doctor, social-worker, other.
- `delivery_mode`: (fijo, puede ser catálogo) on_site, home_visit, kindergarten, school, medical, phone, online.

Los selects de catálogo en UI reusan el patrón existente de pickers de catálogo de gallium y el cache invalidado por `catalog:changed`.

## Backend — qué extender / crear

**Extender servicios existentes** (`src/server/services/`):
- `center-enrollment.service.ts`: `enrollService` acepta `enrollmentReasonCode`; `closeEnrollmentService` acepta `closureReasonCode`. Zod en `src/server/http/schemas/case.ts` (`enrollmentCreateSchema`, `enrollmentUpdateSchema`).
- `activity-event.service.ts`: `logEventService`/`logBatchService` aceptan `deliveryMode`, `locationDetail`, `specialistIds: string[]` (crea filas junction, primer id = creador). Nuevo `findSimilarService` (mismo beneficiario/centro/actividad/kind ±30min ±0.25h) y `listEventsBySpecialistService` (para la página global). Endpoints: `GET .../activity-events/find-similar`, `GET /api/activity-events/by-specialist`. Zod en `src/server/http/schemas/docs-hours.ts`.
- `beneficiary-case.service.ts`: `closePreconditionsService` ya cubre activeEnrollments/draftForms/missingRequiredDocs — se reusa para los gates del header. `closeCaseService` auto-cierra la inscripción GENERAL-CNTR (regla legacy) si existe.
- `createBeneficiaryService`: setear `caseCode` (generación), `caseType`, `assignedWorkerId`, `referralDate` desde el form de alta/edición.

**Crear servicios:**
- `beneficiary-contact.service.ts`: list/upsert/delete + enforce único primary. Endpoints REST anidados `/api/beneficiaries/[id]/contacts` (+ `[contactId]`).
- `case-feed.service.ts` (o extender history): agrega eventos (enrollments, activity_events, donations, enrollment_notes, ciclo de caso) → timeline ordenado para el Summary. Reusa la infra de `HistoryTab`/history service existente donde sea posible.

**ACL:** todos los endpoints pasan por `assertBeneficiaryAccess(ctx, beneficiaryId, 'read'|'write')` (IDOR-safe, office-scoped). Contactos y eventos heredan el gate `beneficiary:*`. La página global Log-hours filtra por especialista + office scope.

## UI — arquitectura

Base: `src/app/(dashboard)/beneficiaries/[id]/` (page.tsx con `TABS` hard-coded + `?tab=`), `BeneficiaryDetailHeader.tsx`, `tabs/*`.

1. **Tabs dinámicos por centro:** `page.tsx` lee las inscripciones (activas + cerradas) y agrega, después de los tabs base, un tab por inscripción. Clave de tab `center:<enrollmentId>`; cerrados en gris pero clickeables. Render → nuevo `tabs/CenterTab.tsx` (chips de servicios del centro, metadata enrolled-on/by + reason + recommended-by, botón "Close enrollment", feed unificado del centro, "+ Add").
2. **Picker de inscripción:** nuevo modal `AddCenterModal` (reusa `ModalFormShell`): center picker (centros de la oficina del beneficiario, excluye ya-inscritos activos) + `enrollment_reason` select + recommended-by + notas → `POST .../enrollments`. Reemplaza el input crudo de `EnrollmentsTab.tsx`. Botón "Add Center" en header.
3. **Diálogo Log-activity (componente compartido `LogActivityDialog`):** cascada beneficiario→centro(inscripciones activas)→actividad(actividades del centro vía servicios); toggle directo/indirecto; fecha/hora (maxDate=now); multi-especialista (default = usuario actual, creador); horas (decimal, default 1); `deliveryMode` + `locationDetail` (solo directo); notas. Pre-bind + lock de campos según origen (header / "+ Add" por-centro / global). Llama `find-similar` pre-submit y muestra banner de posible duplicado. Reemplaza los inputs crudos de `HoursTab.tsx`.
4. **Página global Log hours:** ruta `src/app/(dashboard)/log-hours/` + entrada de nav. Tabla cross-beneficiario (Date/Time, Kind pill, Beneficiary chip→detalle, Activity, Center, Hours, Caseworker) desde `GET /api/activity-events/by-specialist`. Botón "+ Log hours" abre `LogActivityDialog` sin lock.
5. **Tab People:** nuevo `tabs/PeopleTab.tsx` (lista: ★primary, first/last name, relationship, phone, email) + `UpsertContactModal`. Summary muestra el primary contact.
6. **Feed de actividad en Summary:** `SummaryTab.tsx` añade timeline desde `case-feed.service` (icono+color por tipo, autor, fecha, "View" para forms). Filtro por chip de servicio (opcional).
7. **Pickers Donations/Pathways:** `DonationsTab` usa picker de `donation_item` (multi-línea, cantidad); `PathwaysTab` usa picker de `pathway`. Eliminan ids crudos.

i18n: todas las cadenas vía `useTranslations()` (next-intl), claves nuevas propagadas a en/es (skill `add-translation-key`).

## Slices verticales (orden de entrega — Approach 1)

Una migración de schema primero, luego slices demoables/verificables con Playwright:

- **Slice 0 — Migración + catálogos + seed/backfill.** Una migración Prisma con todos los deltas; seed de catálogos; backfill de `caseCode` y junction de especialistas. `typecheck` + smoke DB.
- **Slice 1 — Campos de caso + header.** `caseType`/`caseCode`/`assignedWorker`/`referralDate` en form de alta/edición y en Summary/lista; header con Add Center / Close case (con preconditions) / Archive.
- **Slice 2 — Inscripción + workspace por-centro.** `AddCenterModal` + tabs dinámicos + `CenterTab` con feed y "+ Add".
- **Slice 3 — Diálogo Log-activity (paridad) + global Log hours.** Multi-especialista, deliveryMode/location, grupos, find-similar; página global.
- **Slice 4 — People/contactos + feed en Summary + pickers Donations/Pathways.**

Cada slice: servicios con tests Vitest + recorrido Playwright (login `superadmin@ga10.com`/`sample`, app en `:3650`).

## Testing y verificación

- **Vitest** por servicio nuevo/extendido (enroll con reason, log multi-especialista, find-similar, contact único-primary, generación de caseCode, close-preconditions).
- **Playwright** por slice: inscribir vía picker → ver tab de centro → loguear actividad (verificar horas en summary y en global log-hours) → añadir contacto → confirmar primary en summary.
- `pnpm typecheck` 0 errores; build compila (el build estático de dev puede fallar en páginas preexistentes ajenas — conocido).

## Riesgos / decisiones abiertas

- **`office.code` para `caseCode`:** si `office` no tiene código corto, se añade en esta migración (o se deriva). Confirmar formato exacto (`FOC-<code>-<seq4>`).
- **`relationship` y `delivery_mode` como catálogo vs enum fijo:** se proponen como catálogo por editabilidad; aceptable degradar a set fijo si se prefiere.
- **Feed de Summary vs History tab:** se reusa la infra de history; evaluar si el feed es una vista nueva o un modo del history existente para no duplicar.
- **GENERAL-CNTR auto-close al cerrar caso:** regla legacy; se replica solo si gallium siembra un centro "general" equivalente (verificar en seed).

## Follow-ups (no en este spec)

C (workflow forms con aprobación), D (Outcomes: indicadores/escalas/bindings/measurement + hook de extracción + risk-level), E (dashboards + 11 reportes). El feed de Summary y el global log-hours dejan ganchos para E.
