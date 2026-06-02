# Offices Refactor — Phase 5 (Tests & Polish) Implementation Plan

> REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Finalize the refactor: consolidate the offices i18n namespace + sync all 7 locales; rewrite the Playwright e2e suite per offices-spec.md §18 (using the Phase-3 class-name contract); verify cross-module integrations still work; run knip for orphans; final gate.

**Gate throughout:** web typecheck stays **0**; worker typecheck passes; office Vitest green.

Branch `offices-refactor` (continues from Phase 4 HEAD `f74a570`). References: offices-spec.md §16 (functional cases), §17 (usability), §18 (Playwright). E2E infra: `apps/web/playwright.config.ts` (webServer `pnpm dev`, baseURL :3000), `e2e/auth.setup.ts` (admin@ga10.local / Admin123!Admin → storageState), `e2e/offices.spec.ts` (current 4 tests, to rewrite). Class-name contract is listed in the Phase 3 plan.

---

## Task 1 (= queued #24): Consolidate offices i18n namespace + sync 7 locales
**Files:** `components/offices/badges.tsx`, `app/(dashboard)/admin/offices/components/TreeSearch.tsx`, `messages/*.json`.
- [ ] Move the top-level `offices.statusActive/statusInactive/statusDeleted` and `offices.tree.{searchPlaceholder,officesCount,collapseAll,expandAll}` keys INTO `dashboardPages.offices.*` (status*) and `dashboardPages.offices.tree.*`, and update `badges.tsx` (`useTranslations('dashboardPages.offices')`) + `TreeSearch.tsx` (`useTranslations('dashboardPages.offices.tree')`) to read from there. Remove the now-orphaned top-level `offices.*` block if nothing else uses it (grep first). Also remove orphaned `dashboardPages.offices.viewList` if unused.
- [ ] Run `pnpm i18n:sync` (or the project's documented i18n key-sync) so all new `dashboardPages.offices.*` keys propagate to de/fr/es/it/pt/ar (TODO-prefixed translations are acceptable per the i18n rule).
- [ ] Validate all 7 JSON files parse; typecheck 0; commit.

## Task 2: Rewrite Playwright e2e suite
**Files:** `apps/web/e2e/offices.spec.ts`.
- [ ] Rewrite per offices-spec.md §18 adapted to `/admin/offices` and the real auth (reuse `e2e/auth.setup.ts` storageState; tests assume an authenticated admin). Cover the high-value cases: tree loads + badges (TC-F01), expand/collapse (F02), expand/collapse all (F03), search + banner + clear (F04) + `/` shortcut (F04b), context menu 5 items (F05), NodePreviewDialog on row click (F06), create office (F07), code validation (F09), quick-add (F10), soft-delete confirm (F12), trash restore (F13), tree/map toggle (F14), detail navigation (F16), load history (F17). Use the class-name contract selectors (`.tree-row`, `.tr-toggle`, `.tr-action`, `.tree-search-input`, `.tree-filter-banner`, `.p-menuitem-danger`, etc.) + role/text selectors.
- [ ] Run the suite against a dev server (`pnpm --filter @ga10/web test:e2e`, which starts `pnpm dev`). NOTE: dev mode (not build) so the pre-existing `/admin/alerts` prerender failure does NOT block e2e. Iterate on selectors until green (or document any environment-blocked tests). Seed the DB first (`pnpm db:seed`) so HQ/NORTH/SOUTH exist.
- [ ] Commit.

## Task 3: Cross-module verification
- [ ] Verify no breakage from the refactor: DMS preview link still points to `/admin/offices/{id}` (`components/dms/DmsPreviewDialog.tsx`); `RecipientPicker` office search still works (`listOffices`); reportable-schema (web + worker) compiles without `objectField`; `office` reports query unaffected; no dangling refs to removed office_ai_settings/list-view/objectField anywhere. Run `grep` sweeps + `pnpm --filter @ga10/web typecheck` + `pnpm --filter @ga10/worker typecheck`.
- [ ] Run `pnpm knip:check` (if knip is available; it was NOT installed earlier — if `knip: not found`, skip and note) and report any NEW offices-related orphans; clean them up.
- [ ] Commit any fixups.

## Task 4: Final gate + holistic review
- [ ] web+worker typecheck (0/pass); full office Vitest green; e2e green (or documented); knip (or skipped). Dispatch a final holistic reviewer over the whole `offices-refactor` branch (master/dev base) for coherence. Update the offices module `AGENTS.md` if structure changed. Summarize for branch finish (do NOT merge without user instruction).

---

## Self-Review notes
- i18n consolidation removes the namespace split introduced in P3 (badges/TreeSearch) — single `dashboardPages.offices.*` namespace.
- e2e runs in dev mode → unaffected by the pre-existing build/prerender failure; that build issue is out of scope (pre-existing, non-offices).
- knip may be unavailable (was intentionally not added in P1) — skip gracefully.
- Branch finish (merge/PR) is deferred to explicit user instruction.
