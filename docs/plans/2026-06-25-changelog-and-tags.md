# Plan v2 — Tags `vX.Y.Z` + CHANGELOG automáticos en el deploy

**Fecha:** 2026-06-25 · **Rev:** v2 (integra revisión de 8 observaciones)
**Branch sugerido:** `feat/release-tags-changelog`
**Estado:** PLAN — no implementado
**Alcance:** Extender el versionado actual para que, en cada push a `master`,
además del bump de versión se **cree y empuje un tag `vX.Y.Z`** (atómico con la
rama) y se **genere/actualice `CHANGELOG.md`** a partir de los commits. La
**GitHub Release** se publica en un workflow aparte disparado por el tag. Todo
**automático en CI**, sin pasos manuales y sin seed previo de tags.

---

## Principio rector: automático, derivado de lo que ya hace el CI

La extensión **no agrega ninguna acción manual**. Todo se deriva de dos fuentes
que ya existen:

1. **El texto de la versión para subir = `version.txt`.** El tag y la sección del
   changelog se nombran `v$(cat version.txt)`, igual que el commit actual ya hace
   `chore(release): v$(cat version.txt)`. No se hardcodea ni se pide número.
2. **Los commits desde el último release.** El changelog se arma del rango
   `<último tag v*>..HEAD`. El "último tag" lo crea el propio deploy en la corrida
   anterior → el sistema se auto-alimenta.

---

## Estado actual (base sobre la que se construye)

`deploy.yml`, push a `master`:

1. **Bump (write)** → `node scripts/bump-version.mjs patch` escribe `version.txt`
   + `package.json#version` (sin commit todavía).
2. Build → `prebuild` regenera `version.generated.ts` desde `version.txt` → queda
   horneado en `/api/version`.
3. **Commit & push (solo si el build pasó)** → `git add version.txt package.json
   apps/web/src/lib/version.generated.ts`; si hay staged → `commit
   "chore(release): v$(cat version.txt) [skip ci]"` + `git push origin
   HEAD:master`.

Hechos que condicionan el diseño:

- `version.txt` actual = **0.1.6** → el próximo deploy genera **0.1.7**.
- **No existen tags `v*`** (solo `backup/...` y `databrowser-phase0-complete`).
- Flujo de integración real: **PRs mergeados con squash** (los commits de `master`
  son títulos de PR) + algunos pushes directos.
- `[skip ci]` es el guard primario anti-loop; `paths-ignore` es el cinturón
  secundario y debe listar todo archivo que toque el commit de release.
- `permissions: contents: write` ya está → cubre push de tags.
- `concurrency` con `cancel-in-progress: true` evita colisiones del push a master.
- `bump-version.mjs` es Node puro, sin deps, con tests — el generador de changelog
  sigue ese patrón.
- Repo remoto: `TutatorDev/gallium-10` (para los compare-links).

---

## Decisiones de diseño (de la revisión)

- **D1 — Disciplina de commits (Obs 1):** lint de **título de PR** vía
  `amannn/action-semantic-pull-request` (liviano, encaja con squash-merge; no
  estorba los pushes directos). Es preventivo, no bloquea el changelog.
- **D2 — Red de seguridad (Obs 1):** los commits que NO matcheen
  `type(scope): subject` van a una sección visible **"Other changes"** (no se
  esconden en Chores) y el script emite a stderr `⚠ N commits sin formato
  convencional`.
- **D3 — Primera corrida (Obs 2):** sin tag `v*` ni `CHANGELOG_BASELINE` → NO se
  vuelca toda la historia; se emite una entrada mínima **"Initial automated
  release"**. Opcionalmente `CHANGELOG_BASELINE=<ref>` acota el rango inicial.
- **D4 — Dos niveles de relevancia (Obs 5):** visible siempre `feat`/`fix`/`perf`
  (+ `⚠ BREAKING`); plegado bajo `<details>Internal changes</details>`:
  `refactor`/`docs`/`test`/`chore`/`ci`/`build`/`style`.
- **D5 — Steps discretos, no jobs (Obs 3):** se mantiene el acople
  write-before-build / commit-after-build (la versión se hornea en el build), pero
  el bloque post-build se divide en steps nombrados para diagnóstico.
- **D6 — Push atómico (Obs 7):** rama + tag en una sola operación
  `git push --atomic` → o entran ambas refs o ninguna.
- **D7 — Release desacoplada (Obs 4):** la GitHub Release se crea en `release.yml`
  (`on: push: tags: ['v*']`), no en el deploy.
- **D8 — Compare-links (Obs 8):** referencias `compare/vPrev...vNew` al pie del
  CHANGELOG.

---

## Fase 1 — Generador de changelog (Node puro, testeable)

**Nuevo:** `scripts/generate-changelog.mjs`

- Firma: `node scripts/generate-changelog.mjs <version> [--write | --stdout]`.
  `<version>` se pasa desde `$(cat version.txt)` en CI.
- **Función pura exportada** `buildChangelogSection(commits, version, dateISO, { repo, prevTag })`
  separada del I/O (git + FS), como `bumpSemver`. Unit-testeable sin git ni FS.
- **Rango de commits (D3):**
  - `git tag --list 'v*' --sort=-v:refname` → primero = `lastTag`.
  - `lastTag` presente → `lastTag..HEAD`.
  - Sin `lastTag` pero con `CHANGELOG_BASELINE` → `BASELINE..HEAD`.
  - Sin ninguno → entrada **"Initial automated release"** (no recorre toda la
    historia). Loguea a stderr el modo usado.
- **Parser** `type(scope): subject`. Tipos reconocidos: `feat`, `fix`, `perf`,
  `refactor`, `docs`, `test`, `chore`, `ci`, `build`, `style`.
- **Clasificación (D4):**
  - **Visible:** Features (`feat`), Bug Fixes (`fix`), Performance (`perf`),
    `⚠ BREAKING CHANGES` (de `!` o footer `BREAKING CHANGE:`).
  - **`<details>` Internal changes:** Refactors, Documentation, Tests, Chores
    (`chore`/`ci`/`build`/`style` agrupados).
  - **Other changes (D2):** todo lo que no matchea el patrón convencional.
- **Filtra:** merges (`--no-merges`), `chore(release)`, asuntos con `[skip ci]`.
- **Salida:**
  - `--write`: prepend de la sección bajo el header de `CHANGELOG.md` (*Keep a
    Changelog*) + actualiza/añade el compare-link al pie (D8). **Idempotente:** si
    ya existe sección `[<version>]`, la reemplaza (no duplica en re-runs).
  - `--stdout`: imprime solo la sección (cuerpo de la Release + tests).
- **Compare-link (D8):**
  `[X.Y.Z]: https://github.com/TutatorDev/gallium-10/compare/vPrev...vX.Y.Z`; en
  la primera versión (sin `prevTag`) → `releases/tag/vX.Y.Z`.
- Fecha: `new Date().toISOString().slice(0,10)` (script Node de CI, no de Workflow).

**Nuevo:** `scripts/generate-changelog.test.mjs` (`node --test`)
- Parsing type/scope/subject; clasificación visible vs internal vs other; filtrado
  de merges/`chore(release)`/`[skip ci]`; detección de BREAKING; reemplazo
  idempotente de sección existente; modo "Initial release" sin tag; formato del
  compare-link (compare vs releases/tag).

**`package.json` scripts:**
- `"changelog": "node scripts/generate-changelog.mjs"`.
- `"changelog:test": "node --test scripts/generate-changelog.test.mjs"` (sumar a
  la suite de versión).

---

## Fase 2 — `deploy.yml`: steps discretos (D5) hasta el tag

Se reemplaza el único step *"Commit & push version bump"* por una secuencia de
steps nombrados, todos `if: github.ref == 'refs/heads/master'` y solo tras build OK:

1. **`Generate changelog`** — `VER="$(cat version.txt)"`;
   `node scripts/generate-changelog.mjs "$VER" --write`.
2. **`Verify release consistency`** (Obs 6) — assert pre-tag:
   - `version.txt` == `package.json#version` == `APP_VERSION` en
     `version.generated.ts`.
   - `CHANGELOG.md` contiene una sección `## [<VER>]`.
   - Falla el job si algo no cuadra (evita tags inconsistentes, que son
     permanentes).
3. **`Commit release`** — `git add version.txt package.json
   apps/web/src/lib/version.generated.ts CHANGELOG.md`; si
   `git diff --cached --quiet` → "No version change" (sin commit, conserva el
   patrón anti-`|| echo`); si hay staged →
   `git commit -m "chore(release): v$VER [skip ci]"`.
4. **`Tag & push (atomic)`** (D6, Obs 7) —
   - Recuperación: si el commit `chore(release)` ya está en `HEAD` pero falta el
     tag (corrida previa que falló entre commit y tag), recrear el tag sobre
     `HEAD` antes de pushear.
   - `git rev-parse -q --verify "refs/tags/v$VER" || git tag -a "v$VER" -m "Release v$VER"`.
   - `git push --atomic origin HEAD:master "refs/tags/v$VER"` → rama+tag en una
     sola operación; o entran ambas o ninguna (sin estado intermedio).

El push del tag **no re-dispara** `deploy.yml` (filtro `on: push: branches`); sí
dispara `release.yml` (Fase 3).

`paths-ignore` de `deploy.yml`: **añadir `CHANGELOG.md`** (el commit de release lo
toca; cinturón secundario).

---

## Fase 3 — `release.yml`: publicación de la GitHub Release (D7, Obs 4)

**Nuevo:** `.github/workflows/release.yml`

```yaml
on:
  push:
    tags: ['v*']
permissions:
  contents: write
```

- Checkout del tag → `VER="${GITHUB_REF_NAME#v}"`.
- `node scripts/generate-changelog.mjs "$VER" --stdout` → cuerpo de la Release.
- Crea la Release: `gh release create "$GITHUB_REF_NAME" --title "$GITHUB_REF_NAME"
  --notes-file -` si `gh` está disponible; fallback `actions/github-script` con la
  REST API (`GITHUB_TOKEN`).
- **Resiliencia:** este workflow es independiente del deploy. Si GitHub Releases
  falla (permisos/disponibilidad), el deploy ya quedó verde y el código
  desplegado; basta re-disparar el tag para reintentar solo la Release.

---

## Fase 4 — Disciplina de PR (D1, Obs 1)

**Nuevo:** `.github/workflows/pr-title-lint.yml`

```yaml
on:
  pull_request:
    types: [opened, edited, synchronize]
```

- `amannn/action-semantic-pull-request` valida que el título del PR sea
  `type(scope): subject` (lista de tipos = la del parser). Como el merge es
  squash, el título del PR se vuelve el commit de `master` → garantiza
  categorización correcta en el changelog en origen.
- No bloquea pushes directos a `master` (no son PRs); para esos, la red de
  seguridad "Other changes" (D2) los hace visibles igualmente.

---

## Fase 5 — Guardrails y documentación

- **`.claude/rules/versioning.md`:**
  - Mover changelog/tags de "Out of scope" a sección activa.
  - Documentar: tag = `v` + `version.txt`; tag apunta al commit de release; push
    **atómico** rama+tag; recuperación si falta el tag; rango con `lastTag` /
    `CHANGELOG_BASELINE` / "Initial release"; `CHANGELOG.md` en `paths-ignore`;
    `release.yml` desacoplado; política de relevancia de dos niveles.
  - Añadir `scripts/generate-changelog.mjs`, `CHANGELOG.md`,
    `.github/workflows/release.yml`, `.github/workflows/pr-title-lint.yml` a los
    `paths:` del front-matter.
- **Skill `versioning-platform/SKILL.md`:** actualizar tabla de componentes +
  "Common tasks"; quitar "Add a changelog / tags: out of scope".

---

## Archivos tocados (resumen)

| Archivo | Cambio |
|---|---|
| `scripts/generate-changelog.mjs` | **nuevo** — generador Node puro |
| `scripts/generate-changelog.test.mjs` | **nuevo** — tests `node --test` |
| `CHANGELOG.md` | **nuevo** — lo crea/actualiza el script |
| `package.json` | scripts `changelog` + `changelog:test` |
| `.github/workflows/deploy.yml` | bloque post-build en steps discretos + `CHANGELOG.md` en `paths-ignore` |
| `.github/workflows/release.yml` | **nuevo** — Release `on: push: tags` |
| `.github/workflows/pr-title-lint.yml` | **nuevo** — lint de título de PR |
| `.claude/rules/versioning.md` | guardrails actualizados |
| `.claude/skills/versioning-platform/SKILL.md` | doc actualizada |

---

## Trazabilidad de la revisión (8 observaciones)

| Obs | Resolución |
|---|---|
| 1 — disciplina de commits | D1 (lint título PR) + D2 (bucket "Other changes" + warning) |
| 2 — primera corrida gigante | D3 ("Initial release" + `CHANGELOG_BASELINE` opcional) |
| 3 — step con muchas responsabilidades | D5 (steps discretos, sin romper el acople build) |
| 4 — desacoplar Release | D7 (`release.yml` con `on: push: tags`) |
| 5 — ruido para el usuario | D4 (visible feat/fix/perf + `<details>` interno) |
| 6 — validación previa al tag | Step `Verify release consistency` (Fase 2.2) |
| 7 — fallo parcial | D6 (`git push --atomic`) + recuperación de tag faltante |
| 8 — compare-links | D8 (link `compare/vPrev...vNew` al pie) |

---

## Primera corrida (sin pasos manuales)

Sin tag `v*` ni `CHANGELOG_BASELINE`, la primera vez se emite una entrada mínima
**"Initial automated release"** (no toda la historia) y se crea `v0.1.7`. Desde
ahí cada deploy queda acotado por el tag previo. Si se quisiera un primer rango
concreto, basta exportar `CHANGELOG_BASELINE=<ref>` esa única vez — opcional y no
condiciona el plan.

---

## Riesgos / mitigaciones

- **Re-run de deploy fallido:** `git rev-parse --verify || git tag` evita abort
  por tag existente; `git diff --cached --quiet` evita commit vacío; `--write`
  reemplaza la sección (no duplica); recuperación de tag faltante en Fase 2.4.
- **Fallo entre commit y tag:** mitigado por push atómico (D6); si aún así quedara
  inconsistente, la corrida siguiente recrea el tag sobre el commit de release.
- **Release falla:** aislada en `release.yml`; no afecta el deploy; reintentable.
- **`master` protegido a futuro:** push directo (rama+tag) dejaría de funcionar
  igual que el bump actual → migrar a bump/tag vía PR (ya anotado en
  `versioning.md`). Este plan no lo introduce.
- **Sin dependencias nuevas en el generador** (no `conventional-changelog` ni
  `release-please`): coherente con el patrón Node-puro y builds offline del runner.

---

## Muestra del CHANGELOG (si se aplicara hoy → v0.1.7)

Derivada de los commits reales actuales, con la política de dos niveles (D4) y
compare-link (D8):

```markdown
# Changelog

All notable changes to this project are documented here.
Format based on Keep a Changelog; versions follow SemVer.

## [0.1.7] — 2026-06-25

### Features
- **reports:** designer AI assistant drawer + canvas export/import refinement
- **reports:** signature cargo, designer add-component UX, wizard AI layout config
- **reports:** confirm save/publish when validations are pending
- **reports:** designer lint — outside-margin, empty-value, empty-pivot
- **reports:** new text/number/qr/barcode elements start empty
- **not-found:** redesign 404 page — token-driven Aurora layout + i18n
- **insights:** Print/PDF on every report + clean printout
- **insights:** color-coded, animated report cards on the index
- **insights:** full-width + sticky header on the index landing page
- **insights:** dock controls + full-height scroll across all reports
- **insights:** add InsightsScaffold + dock outcome-trend dropdown

### Bug Fixes
- **reports:** close QA P2 findings (audit, api-key seed, 400s, access scoping)
- **reports:** close QA P1 security findings (IDOR, SSRF, super_admin, edge auth)
- **reports:** designer onboarding tour, templates edit loader, i18n placeholder
- **reports:** scalar element formulas, display conditions, color picker + i18n
- **roles:** use canonical super_admin literal in report-scope + AI write check
- **ui:** sticky-scroll validations table + fill-width outcomes chart
- **dev:** unblock MinIO over http + silence nonce hydration warning (Next 16)
- **insights:** rewrite monthly-stats print to reliably flatten the app shell
- **insights:** chart underfills wrapper, leaving a gap before the table
- **insights:** monthly-stats print truly blank — flatten ancestors + hide FABs
- **insights:** monthly-stats print/PDF was blank — unclip the app shell

<details>
<summary>Internal changes</summary>

### Refactors
- **validations:** use shared g-db-table class for sticky-scroll table
- **data-browser:** remove legacy TableView and usePrimeDataTable toggle

### Documentation
- **components:** list NotFoundBackButton in the components AGENTS.md
- **agents:** update AGENTS.md after TableView/data-import removal
- **insights:** document InsightsScaffold layout convention

### Tests
- **not-found:** cover NotFoundBackButton history-fallback branch
- **insights:** wrap InsightsScaffold tests in NextIntlClientProvider
- **insights:** unit-test InsightsScaffold scroll/fill/controls regions

### Chores
- **i18n:** remove orphan legacy dashboardPages.reports namespace
- **data-browser:** remove ExpandedDetail/SummaryRow orphaned by TableView
- **deps:** remove knip-reported unused dependencies
- **queues:** remove deprecated data-import producer + worker shim
</details>

[0.1.7]: https://github.com/TutatorDev/gallium-10/compare/v0.1.6...v0.1.7
```

En GitHub: el tag **`v0.1.7`** (push atómico con `master`) apunta al commit
`chore(release): v0.1.7 [skip ci]`, y `release.yml` publica la Release con ese
mismo cuerpo.
