# Migración funcional legacy (Casper zn45) → proyecto actual (gallium-10)

**Fecha:** 2026-06-17
**Autor:** Abel
**Estado:** Spec aprobado — pendiente plan de implementación por bloques

## Contexto

- **Proyecto legacy:** `/home/abel/tutator-dev/casper/casper-zn45` — Fastify + TypeScript (backend), Angular SPA/PWA (frontend), `form-engine-ui` aparte, Prisma, Casbin.
- **Proyecto actual (destino):** `/home/abel/tutator-dev/gallium/gallium-10` — monorepo pnpm, Next.js App Router (full-stack), servicios en `apps/web/src/server/services`, Route Handlers en `apps/web/src/app/api`, páginas en `apps/web/src/app/(dashboard)`, Prisma, Casbin, BullMQ, WebSocket (`ws`), next-intl.

**Objetivo:** trasladar la **lógica y comportamiento funcional** de las funcionalidades del legacy que aún no existen en el proyecto actual, **adaptándolas al nuevo stack**. No se copia código ni diseño visual.

## Convención del stack actual (aplica a todos los ítems)

- Entidades nuevas como modelos Prisma (migración vía skill `add-prisma-migration`).
- Lógica de dominio en `apps/web/src/server/services/*.service.ts`.
- Endpoints como Route Handlers en `apps/web/src/app/api/*`.
- Páginas en `apps/web/src/app/(dashboard)/*`.
- Listados con el **Entity List Toolkit** + componente `DataBrowser`.
- Permisos vía **Casbin** (objeto/acción/oficina).
- Textos vía **next-intl** (skill `add-translation-key`) — sin strings hardcodeados.
- Trabajos pesados/periódicos con **BullMQ**; tiempo real con **`ws`**.
- Entidades padre↔hijo: skill `new-composite-module`. Entidades simples: skill `new-module`.

## Reemplazos intencionales (NO migrar)

El proyecto actual ya tomó decisiones de arquitectura; estas funcionalidades legacy tienen sustituto y **no se migran**:

| Legacy | Sustituto en actual | Decisión |
|--------|---------------------|----------|
| 2FA / TOTP | Passkeys (WebAuthn) — lock 2026-05-09 | No migrar |
| `zinc` (sync offline) | `sync.service` (3-way merge, registry) | No migrar |
| `freshdesk` (tickets externos) | `portal_support_ticket` interno | No migrar |
| `gen` (CRUD genérico dinámico) | Servicios por dominio | No migrar |
| Multi-proveedor IA en BD (`ai_provider_config`) | env + Langfuse + `ai_capability` | No reintroducir (salvo confirmación) |
| `iframe` allowlist | Embedding nativo Next.js | No migrar |
| Servicios Angular | Reescritura React/Next (solo cambio de stack) | No migrar |
| **Firma electrónica (DocuSeal)** | — | **Excluido del alcance por decisión de Abel (2026-06-17)** |

## Alcance confirmado

Se migran **todos** los gaps salvo DocuSeal: bloques A (casos), B (modelo organizacional), C (horas), D (donaciones), E (docs requeridos — **sin** firma), F (IA faltante), G (admin).

**Prioridad de arranque:** Bloque B (modelo organizacional), por ser prerequisito de casi todo lo demás.

## Lectura general del estado actual

El proyecto actual **ya iguala o supera** al legacy en: auth/passkeys, DMS, biblioteca, form-engine, consent, catálogos, anonimización, alertas, oficinas, sync y **reportes** (muy por encima: PKI, broadcasting, marketplace) y DataBrowser.

El **gran bloque faltante es el núcleo de gestión de casos del legacy**: modelo **Centros → Servicios → Actividades**, inscripciones, registro de horas, documentos requeridos, donaciones, ciclo de vida del caso y pathways. Todo interconectado.

---

# Plan de migración (por bloques, ordenado por dependencias)

## BLOQUE 1 — Fundación organizacional (primero)

### 1. Catálogos organizacionales: Centros, Servicios, Actividades
- **Módulo:** Admin / Organización
- **Descripción funcional:** Tres catálogos jerárquicos. Un **Servicio** es una oferta programática nacional; una **Actividad** es una acción concreta que pertenece a uno o más servicios; un **Centro** es una sede que ofrece servicios y es operada por oficinas. Cada uno: código inmutable, nombre/descripción multiidioma, ícono, color, estado activo/inactivo, soft-delete.
- **Comportamiento esperado:** CRUD con búsqueda por código (URL-friendly), listados paginados/filtrables (DataBrowser), labels resueltas en idioma de UI, "resumen" por entidad (contadores de hijos activos).
- **Consideraciones de adaptación:** Modelos `center`, `service`, `activity` (+ traducciones o JSON i18n alineado a `consent`/`catalog`). Resolución de labels en servidor (RSC). ACL Casbin por objeto.
- **Dependencias:** ninguna.
- **Prioridad:** Alta

### 2. Vinculaciones jerárquicas (join tables) con orden y estado
- **Módulo:** Admin / Organización
- **Descripción funcional:** Relaciones N-N gestionables: `office ↔ center`, `center ↔ service`, `service ↔ activity`. Cada vínculo es ordenable (sortOrder), activable/desactivable y con **attach idempotente** (revive soft-deleted en lugar de duplicar).
- **Comportamiento esperado:** Endpoints attach/detach, reordenar (bulk), toggle on/off, "find by" en ambas direcciones. UI de administración tabbed en el detalle de cada entidad.
- **Consideraciones de adaptación:** Tablas join con `deletedAt`; helper compartido "undelete-on-attach". Reusar `office.service` para el lado oficina.
- **Dependencias:** ítem 1.
- **Prioridad:** Alta

### 3. Picker "actividades por centro"
- **Módulo:** Organización (consumo)
- **Descripción funcional:** Resolver la lista plana de actividades efectivamente ofrecidas en un centro (join center→service→activity), en idioma de UI. Insumo del registro de horas.
- **Comportamiento esperado:** Endpoint de lectura + componente picker reutilizable.
- **Consideraciones de adaptación:** Query con joins en el servicio; cachear en cliente (patrón catalog client cache + invalidación WS de esta rama).
- **Dependencias:** ítems 1, 2.
- **Prioridad:** Alta

## BLOQUE 2 — Gestión de casos sobre beneficiarios

### 4. Inscripciones de beneficiario en centro (enrollment)
- **Módulo:** Beneficiarios
- **Descripción funcional:** Enrolar beneficiario en centro (validando centro activo y perteneciente a la oficina del beneficiario), cerrar con razón, reenrolar una cerrada, editar metadata (recomendado por, notas).
- **Comportamiento esperado:** Sub-recurso `/api/beneficiaries/[id]/enrollments`, listado abiertas/cerradas con labels traducidas, nueva pestaña en detalle de beneficiario.
- **Consideraciones de adaptación:** Modelo `center_enrollment`; reglas de negocio en el servicio; auditoría `entity-log`.
- **Dependencias:** ítems 1, 2; beneficiarios.
- **Prioridad:** Alta

### 5. Notas por centro / inscripción
- **Módulo:** Beneficiarios
- **Descripción funcional:** Notas contextualizadas a (beneficiario, centro, inscripción). Crear, editar, soft-delete, listar por inscripción y por caso (autor enriquecido).
- **Comportamiento esperado:** Extender `beneficiary-note.service` con `centerId`/`enrollmentId` opcionales y filtros. Cierra gap `Parcial`.
- **Consideraciones de adaptación:** Migración Prisma aditiva (FKs nullable).
- **Dependencias:** ítem 4.
- **Prioridad:** Media

### 6. Ciclo de vida del caso (cerrar / reabrir / archivar)
- **Módulo:** Beneficiarios
- **Descripción funcional:** **Cerrar caso** con **precondiciones** (formularios borrador, docs requeridos faltantes, inscripciones activas) + sello fecha/usuario/razón; **reabrir** (limpia cierre, sin recrear inscripciones); **archivar/desarchivar** (sellos, sin precondiciones).
- **Comportamiento esperado:** Endpoints `/close-preconditions`, `/close`, `/reopen`, `/archive`, `/unarchive`. UI muestra bloqueo de precondiciones antes de cerrar.
- **Consideraciones de adaptación:** Precondiciones cruzan form-engine (borradores), docs requeridos (ítem 9) e inscripciones (ítem 4). Implementar precondición de docs tras ítem 9 o detrás de flag.
- **Dependencias:** ítems 4, 9; form-engine.
- **Prioridad:** Alta

### 7. Búsqueda rápida de beneficiarios
- **Módulo:** Beneficiarios
- **Descripción funcional:** Búsqueda por código de caso/nombre, acotada a la oficina del usuario, top-N (typeahead).
- **Comportamiento esperado:** Endpoint ligero; integrar con `search.service` o query dedicada para selector global.
- **Consideraciones de adaptación:** Scoping por oficina (ACL); reuso de búsqueda cross-model.
- **Dependencias:** beneficiarios.
- **Prioridad:** Media

### 8. Engagement / Pathways
- **Módulo:** Beneficiarios
- **Descripción funcional:** Suscribir beneficiario a un "pathway" (idempotente si hay abierto); cerrar con estado/fecha/usuario/notas; listar (abiertos primero).
- **Comportamiento esperado:** Catálogo `pathway` + sub-recurso `engagement` con pestaña en detalle.
- **Consideraciones de adaptación:** Decidir si `pathway` es catálogo organizacional (reusar patrón ítem 1) o tabla simple. Auditoría `entity-log`.
- **Dependencias:** beneficiarios; opcionalmente catálogo bloque 1.
- **Prioridad:** Media

## BLOQUE 3 — Registro de horas / actividad

### 9. Documentos requeridos por centro/servicio + vista por beneficiario
- **Módulo:** Organización + Beneficiarios + DMS
- **Descripción funcional:** Reglas de qué doc-types exige cada centro y cada servicio (orden, on/off, conteo de uso). Para un beneficiario, **unión** de requisitos aplicables con estado (subido/faltante/deshabilitado). Admin de **doc-types** con labels multiidioma y **auto-traducción IA** opcional.
- **Comportamiento esperado:** Tablas `center_required_doc` / `service_required_doc` ligadas a `dms_def` (existe). Endpoint "docs requeridos por beneficiario" que cruza inscripciones + DMS. Completar admin `required-doc-admin` (hoy `Parcial`).
- **Consideraciones de adaptación:** Reusar `dms_def` y traducción IA de `catalog-ai.service`. Alimenta la precondición de cierre (ítem 6).
- **Dependencias:** ítems 1, 2; DMS.
- **Prioridad:** Alta (prerequisito de ítems 6 y 10).

### 10. Eventos de actividad y registro de horas
- **Módulo:** Beneficiarios / Actividad
- **Descripción funcional:** Registrar horas **directas/indirectas** por beneficiario; **sesión grupal** (un evento para N beneficiarios con `sessionId`); **multi-especialista**; auto-enrolar al servicio si el evento es directo. Feeds por centro/caso/especialista; **resumen de horas** por beneficiario y tipo; **detección de duplicados** (ventana ±tiempo/±horas).
- **Comportamiento esperado:** Modelo `activity_event`; endpoints create / create-multi / find-by-(center|case|specialist) / hours-summary / find-similar. Cálculos en el servicio.
- **Consideraciones de adaptación:** Batch grupal en transacción Prisma; detección de duplicados como query con tolerancias; auditoría `entity-log`.
- **Dependencias:** ítems 1–4.
- **Prioridad:** Alta

### 11. UI de "Registrar horas" (log-hours)
- **Módulo:** Beneficiarios / Actividad
- **Descripción funcional:** Captura: beneficiario(s) → centro → actividad (picker ítem 3) → especialista(s) → horas/tipo → notas → guardar en lote.
- **Comportamiento esperado:** Ruta nueva en `(dashboard)` con formulario y validación; patrón de formularios/modales existente.
- **Consideraciones de adaptación:** Reusar componentes de selección; sin replicar diseño Angular.
- **Dependencias:** ítems 3, 10.
- **Prioridad:** Media

## BLOQUE 4 — Donaciones, IA y Admin

### 12. Donaciones
- **Módulo:** Beneficiarios / Donaciones
- **Descripción funcional:** Catálogo de **artículos donables** (categoría, unidad, ícono, color, código inmutable) + **registro de donaciones** a beneficiario con líneas de ítems, fecha, notas; listar con nombres enriquecidos; editar/soft-delete; resumen de uso por artículo.
- **Comportamiento esperado:** `new-composite-module` (donación padre, líneas hijo) + catálogo `new-module` para artículos. Pestaña de donaciones en beneficiario.
- **Dependencias:** beneficiarios; catálogo de artículos.
- **Prioridad:** Media

### 13. IA: Documento → esquema de formulario
- **Módulo:** IA / Form-engine
- **Descripción funcional:** Subir Word/PDF/XLSForm/imagen escaneada y, con visión IA, **proponer un esquema de formulario** (campos, tipos, validaciones).
- **Comportamiento esperado:** Nueva capacidad IA (skill `add-ai-capability`) bajo `/api/form-engine/ai/`; reusar `ai.service` + Claude (modelos vigentes) y el authoring de form-engine para materializar el esquema.
- **Consideraciones de adaptación:** Registrar como `ai_capability` con tier/visibility; usar runtime IA + observabilidad (Langfuse).
- **Dependencias:** form-engine; suite IA.
- **Prioridad:** Media

### 14. IA: Dashboard de uso y costos + modos de generación de texto
- **Módulo:** IA / Admin
- **Descripción funcional:** (a) Dashboard de **totales USD/tokens/llamadas**, por plantilla y log paginado (sobre `ai_prompt_log`). (b) Modos de **generación** legacy (essay/summary/grammar/Q&A) si siguen siendo requeridos.
- **Comportamiento esperado:** Vistas de agregación sobre `ai_prompt_log`; endpoints `/api/admin/ai-usage/*`. Modos de generación como capacidades IA adicionales.
- **Consideraciones de adaptación:** Cierra gap `Parcial`. No reintroducir multi-proveedor en BD salvo confirmación.
- **Dependencias:** suite IA.
- **Prioridad:** Baja

### 15. Admin: métricas de infraestructura + inbox interno + email transaccional
- **Módulo:** Admin / Sistema
- **Descripción funcional:** (a) **Métricas de infra** (CPU/memoria/disco) + **logins recientes** + **DAU** en dashboard admin. (b) **Inbox** interno bidireccional (enviar/leer/favoritos/archivar/buscar). (c) Verificar/explicitar **email transaccional** (HTML/adjuntos/test) dado que existe `mailer/`.
- **Comportamiento esperado:** Muestreo periódico de métricas (BullMQ) + endpoints admin; modelo de mensajería para inbox; confirmar capacidades del `mailer`.
- **Consideraciones de adaptación:** Reusar `monitoring-log`/`system-log` para métricas y logins. Inbox como módulo nuevo si se confirma necesidad (vs. ampliar notificaciones).
- **Dependencias:** ninguna dura.
- **Prioridad:** Baja

---

## Orden de ejecución recomendado

```
1 → 2 → 3          (fundación organizacional)
        ↓
4 → 5,7,8          (casos sobre beneficiarios)
9                  (docs requeridos — habilita precondición)
6                  (ciclo de vida del caso)
10 → 11            (horas)
12, 13             (donaciones, IA doc→form)
14, 15             (IA usage, admin) — cierre
```

## Notas finales

- Cada bloque tendrá su propio plan de implementación detallado (skill `writing-plans`) antes de tocar código.
- Para entidades nuevas, seguir `_templates/` y los `AGENTS.md` locales.
- Reglas de `.claude/rules/*.md` aplican según los `paths:` de cada archivo editado.
