# Plan — Bulk anonymization: multi-table con configuración por tabla

**Fecha:** 2026-06-16
**Branch sugerida:** `feat/anonymizer-bulk-multitable`
**Autor:** Sara

## Contexto y alcance

El requerimiento: en la sección **bulk** de anonimización, poder **seleccionar todas las
tablas disponibles** para anonimizar y **configurar cada tabla con presets de campos** a
anonimizar.

Decisiones de alcance (confirmadas con el usuario 2026-06-16):

- **"Todas las tablas disponibles" = las 3 entidades ya registradas**: `beneficiary`,
  `user`, `office` (`ANONYMIZER_ENTITY_TYPES` / `ANONYMIZER_ENTITY_TYPE_META`). No se
  registran modelos Prisma nuevos.
- **"Presets de campos por tabla" = configuración por tabla en la corrida** (efímera, no
  persistida). Reutiliza los presets de **valor** existentes (sistema + custom de
  `anonymizer_preset`). No se crea ninguna tabla/entidad nueva.

### Hallazgo clave (acota el trabajo)

El pipeline de redacción para `user` y `office` **ya existe end-to-end**: el flujo single
los soporta vía `Step1Entity`, `getEntityRecord` y el worker resuelve por `entityType`. El
POST `/api/admin/anonymizer/bulk` **ya es genérico** (acepta cualquier `entityType`).

Lo único cableado a `beneficiary` es:
- El listado de candidatos del bulk (`listBulkCandidates` en el repositorio).
- La UI del bulk (`bulk/bulk-client.tsx`: `BENE_FIELDS`, `DEFAULT_SEL`,
  `entityType: 'beneficiary'` fijo).

**Sin cambios:** worker (`apps/worker/src/jobs/anonymizer.job.ts`), tabla `anonymizer_log`,
presets de valor (`anonymizer_preset`), flujo single. **No hay migración de BD.**

---

## Fase 0 — Validación del shape de datos (HECHA)

Verificado contra `packages/shared/src/types/anonymizer.ts`:

- `ANONYMIZER_FIELDS` tiene las **3 tablas pobladas**:
  - `beneficiary` → 11 campos (firstName, lastName, email, username, password,
    birthDate, photo, genderCt, gradeLevel, cityCt, teacherCt).
  - `user` → 9 campos (firstName, lastName, email, username, password, phone, address,
    birthDate, profileImage).
  - `office` → 7 campos (address, addressStreet, addressPostalCode, addressCity, phone,
    gpsCoordinates, notes).
- **`office` NO tiene campo `email`.** El `email` que devuelve la fila candidata
  (Fase 1) es **solo de display**, no un campo anonimizable. El modal de campos
  (`ANONYMIZER_FIELDS[office]`) nunca ofrecerá email para office → no hay riesgo de
  redactar un email vacío ni logs de éxito engañosos (resuelve gaps #6 y #7).

Conclusión: se puede construir la UI de la Fase 2 sobre `ANONYMIZER_FIELDS[type]` con
confianza; no hay supuestos pendientes sobre el shape.

---

## Fase 1 — Backend: listado de candidatos table-aware

Único cambio real de servidor.

1. `apps/web/src/server/repositories/anonymizer.repository.ts`
   - Generalizar `listBulkCandidates(prisma, take)` → `listBulkCandidates(prisma, entityType, take = 50)`.
   - `switch` por tipo (mismo patrón que `searchEntities` / `getEntityRecord`):
     - `beneficiary`: query actual.
     - `user`: `prisma.user.findMany` (sin office → `office: ''`).
     - `office`: `prisma.office.findMany` (name/code; `email: ''` solo display).
   - Parametrizar el filtro de `active`/`pending` por el `entityType` recibido.
   - **Tope de 50 en el repositorio** (`take = 50`): el GET nunca devuelve >50 filas, así
     el límite del GET y el del POST (`anonymizerBulkSchema.entityIds.max(50)`) quedan
     alineados y la UI no puede seleccionar más de lo que el POST acepta (resuelve #2).
     Paginación real queda fuera de alcance (mejora futura, documentada abajo).

2. `apps/web/src/server/services/anonymizer.service.ts`
   - `listBulkCandidatesService(ctx, entityType)`.

3. `apps/web/src/server/http/schemas/anonymizer.ts`
   - Nuevo `anonymizerBulkCandidatesQuerySchema = z.object({ entityType }).strict()`.

4. `apps/web/src/app/api/admin/anonymizer/bulk/route.ts`
   - GET: parsear `entityType` del query string (validado) y pasarlo al service.
   - POST: **sin cambios** (ya genérico).

5. `apps/web/src/lib/api/anonymizer.ts`
   - `getBulkCandidates(entityType)` con el query param.

## Fase 2 — Frontend: refactor de estado por tabla

El grueso del trabajo, en `apps/web/src/app/(dashboard)/admin/anonymizer/bulk/bulk-client.tsx`.

### 2.0 — Definir las keys i18n al inicio (resuelve #8)

Antes de escribir JSX, declarar los **nombres** de las nuevas keys bajo
`adminPages.anonymizer.bulk.*` y usarlas desde el primer render vía
`useTranslations('adminPages.anonymizer')`. **Nada de strings hardcodeados** (regla i18n:
"never hardcode user-visible strings"). El **valor** se agrega a `apps/web/messages/en.json`
únicamente, y luego `pnpm i18n:sync` siembra los otros 6 idiomas con prefijo `[TODO]`. La
traducción real es **DB-first** (`/admin/translations` → Publish); el JSON es solo fallback
de build. La Fase 4 cubre el sembrado; las keys existen desde ya para no dejar texto sin
cubrir.

### 2.1 — Hook `useBulkTablesState` (`admin/anonymizer/hooks/useBulkTablesState.ts`)

> Ubicación según convención del módulo: los hooks del anonymizer viven en el **único**
> directorio `admin/anonymizer/hooks/` (junto a `useGrace.ts` y `useAnonymizerJob.ts`), no
> en un `bulk/hooks/` aparte. Es un hook feature-specific → co-locado, no va en `src/hooks/`.

Estado **indexado por `entityType`**. Contrato explícito:

```
type TableState = {
  selectedRows: Set<string>;   // ids de filas elegidas (requiere candidatos cargados)
  fieldSel: Set<string>;       // campos elegidos — INDEPENDIENTE de la carga de filas
  fieldRules: Map<string, AnonymizerFieldRule>;
};
state: Record<AnonymizerEntityType, TableState>;
```

- **Independencia carga ↔ campos (resuelve #1):** `fieldSel`/`fieldRules` derivan de
  `ANONYMIZER_FIELDS[type]` (estático), por lo que se pueden configurar **sin** que la
  query de candidatos haya resuelto. La **selección de filas** sí requiere candidatos
  cargados (no se puede seleccionar lo que no se ha listado). El hook inicializa
  `TableState` para las 3 tablas en el primer render, independientemente del estado de sus
  queries.
- **Selectores derivados (resuelve #3 y #10):** el hook expone helpers calculados a partir
  de las filas ya cargadas + el estado, **sin** estado redundante ni fetch extra:
  - `pendingCount(type, rows)` = nº de filas seleccionadas con `pending === true`.
  - `eligibleIds(type, rows)` = ids seleccionados con `pending === false`.
  - `isConfigured(type, rows)` = `eligibleIds(type, rows).length >= 1 && fieldSel(type).size >= 1`.
    **Criterio oficial de "tabla configurada": ≥1 fila elegible Y ≥1 campo.**

### 2.2 — Selector de tablas y default (resuelve #5)

- Las **3 tablas se muestran siempre** como chips/tabs desde `ANONYMIZER_ENTITY_TYPE_META`
  (icono + label vía `entityTypes.*`).
- **Tabla activa por defecto: `beneficiary`** (mantiene el comportamiento actual). El tab
  activo solo controla **qué lista/config se ve**; no es opt-in de participación.
- Una tabla **participa en la corrida** solo si cumple `isConfigured` (≥1 fila elegible +
  ≥1 campo). El chip de cada tabla muestra un badge con su resumen (`N · M`) cuando aplica.

### 2.3 — Carga perezosa por tabla

- Un `useQuery` por `entityType` (key `['anonymizer','bulk','candidates', type]`),
  habilitado al activar la tabla (`enabled: type === active || alreadyVisited`).
- El badge `pending` por fila ya viene en `BulkCandidateRow.pending`; el `pendingCount`
  por tabla se deriva (2.1), sin estado ni fetch adicional.

### 2.4 — Config de campos por tabla

- El modal de campos usa `ANONYMIZER_FIELDS[activeType]` en vez de `BENE_FIELDS`.
- Reutiliza `FieldRuleSelector` + `PresetsModal` sin cambios.
- **Convención de modales (AGENTS):** el modal de campos sigue en el canónico `AppDialog`
  (`@/components/ui/AppDialog`); las confirmaciones destructivas (run/grace) siguen con el
  `confirmDialog()` imperativo de PrimeReact. No cambiar este patrón.

## Fase 3 — Frontend: orquestación de la corrida multi-tabla

1. **Resumen de ejecución**: por cada tabla con `isConfigured === true` mostrar
   `N filas · M campos`. El botón "Anonimizar tablas configuradas" se **habilita cuando al
   menos una tabla** cumple `isConfigured` (resuelve #10).
2. **Confirm dialog** que resume conteos por tabla (total entidades elegibles + total
   campos), iterando solo las tablas configuradas.
3. **Run — orquestación SECUENCIAL y tolerante a fallos (resuelve #4):**
   - Iterar las tablas configuradas **en orden, `await` una por una** (no `Promise.all`).
     Coherente con la naturaleza serial del worker y con una agregación determinista.
   - **Si el POST de una tabla falla, NO se aborta el resto**: se captura el error por
     tabla (`try/catch`), se marca esa tabla como fallida y se continúa con las siguientes.
   - Agregar resultados en una estructura por tabla:
     `{ type, created[], skipped[], error? }`.
4. **Progress panel**: totales agregados (sumar `total`, `done`, `failed` de todas las
   tablas). El ticker visual se mantiene sobre el total combinado.
5. **Resumen final**: por tabla → creados / omitidos (pending) / error de enqueue si lo
   hubo. Toast de éxito/parcial según haya tablas fallidas.

> Límite de 50/tabla: ya garantizado en el repo (Fase 1). La UI no necesita slicing porque
> el GET nunca devuelve >50. No hay chunking.

## Fase 4 — i18n (sembrado + publicación)

Procedimiento exacto del módulo (AGENTS + `.claude/rules/i18n.md`):

1. Las keys nuevas y su valor inglés ya están en `apps/web/messages/en.json` (Fase 2.0).
2. Ejecutar `pnpm i18n:sync` → siembra `es/ar/de/fr/it/pt` con prefijo `[TODO]`.
   **No** se hand-editan los 6 JSON.
3. La traducción **real es DB-first**: crear/editar las keys en `/admin/translations` y
   **Publish** (el JSON estático es solo fallback de build, no se reescribe al publicar).

Keys nuevas (bajo `adminPages.anonymizer.bulk.*`): selector/labels de tabla (reutilizar
`entityTypes.*`), "tabla sin configurar", resumen por tabla (`N · M`), confirm/summary
multi-tabla, contadores agregados, resumen parcial con tablas fallidas. Oportunidad:
completar los `[TODO]` de `anonymizer` en `es`.

## Fase 5 — Pruebas

1. **Unit**:
   - `listBulkCandidates` para los **3 tipos** (mock Prisma): verifica el `switch`, el
     mapeo de campos (office sin email real), y el `take = 50`.
   - `anonymizerBulkCandidatesQuerySchema` (acepta los 3 tipos, rechaza desconocidos).
   - Helpers del hook: `isConfigured`, `pendingCount`, `eligibleIds`.
2. **e2e Playwright** — **extender el spec existente `apps/web/e2e/anonymizer.spec.ts`**
   (no crear uno nuevo con route-mocks; ese no es el patrón del módulo). Convención del
   módulo/testing rule:
   - Usar la auth fixture (`e2e/portal/fixtures.ts`) y correr contra **stack Docker
     sembrado real** (`docker compose up && pnpm db:seed`); los datos vienen del seed, no de
     mocks.
   - Los flujos de **selección + configuración multi-tabla son worker-free** → corren
     siempre (hasta el enqueue). El happy-path que **redacta de verdad** se tagea `@worker`
     (necesita Redis + worker + `E2E_BASE_URL=http://localhost:3650`).
   - Escenario: activar las 3 tablas, configurar ≥2 con campos distintos, verificar el
     resumen por tabla y, bajo `@worker`, los conteos agregados tras la corrida.
3. Verificación manual contra el stack en `:3650`.
4. **Gate:** `pnpm --filter @ga10/web typecheck` debe quedar en **0** (convención del
   módulo).

---

## Riesgos / decisiones tomadas

- **Tope de 50 por tabla**: aplicado en el repo (`take`) para alinear GET y POST. Sin
  paginación en esta iteración.
- **Orquestación**: secuencial + tolerante a fallos por tabla (no aborta el resto).
- **Tabla configurada**: ≥1 fila elegible + ≥1 campo.
- **Default activo**: `beneficiary`; las 3 tablas siempre visibles.
- **office.email**: no existe como campo anonimizable; el `email` de la fila es display.
- **`pending` por tabla**: derivado de las filas cargadas, sin estado/fetch extra.

## Mejoras futuras (fuera de alcance)

- Paginación real del listado de candidatos (>50 por tabla).
- Presets de campos **persistidos/reutilizables** por tabla (nueva entidad en BD).

## Orden de ejecución recomendado

Fase 0 (hecha) → Fase 1 (backend, bajo riesgo) → Fase 2 → Fase 3 → Fase 4 → Fase 5.
**Construir la UI (Fase 2) solo después de la Fase 1**, para no desarrollar contra
supuestos del shape de datos.

## Archivos tocados (resumen)

| Fase | Archivo |
|------|---------|
| 1 | `server/repositories/anonymizer.repository.ts` |
| 1 | `server/services/anonymizer.service.ts` |
| 1 | `server/http/schemas/anonymizer.ts` |
| 1 | `app/api/admin/anonymizer/bulk/route.ts` |
| 1 | `lib/api/anonymizer.ts` |
| 2.0 | `apps/web/messages/en.json` (keys nuevas, solo `en`) |
| 2-3 | `app/(dashboard)/admin/anonymizer/bulk/bulk-client.tsx` |
| 2 | `app/(dashboard)/admin/anonymizer/hooks/useBulkTablesState.ts` (nuevo) |
| 4 | `pnpm i18n:sync` (siembra es/ar/de/fr/it/pt) + Publish en `/admin/translations` |
| 5 | `*.repository.test.ts` + `*.test.ts` (schema) + extender `apps/web/e2e/anonymizer.spec.ts` |
