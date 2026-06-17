# Plan — Global search improvements (Command Palette ⌘K)

**Date:** 2026-06-17
**Suggested branch:** `feat/global-search-improvements`
**Author:** Sara

---

## 1. Goal

Turn the current ⌘K into an Algolia/Raycast-style search:

1. Search beneficiaries, documents, forms and reports, showing relevant, grouped results.
2. Offer quick access to the most-used sections and recent items.
3. Make it **efficient and cheap on resources** (cache, scoped fields, correct indexes,
   gating of the expensive mode).

---

## 2. Current state, verified (against the code)

| Piece | Reality (verified) |
|-------|--------------------|
| Trigger | `components/AppShell/index.tsx` dispatches `CustomEvent('commandpalette:open')` (desktop + mobile button); ⌘K is listened for in the palette |
| Component | `components/CommandPalette.tsx`, mounted in `Providers.tsx` |
| Local navigation | `NAVIGATION_ITEMS` (7 items), `scoreMatch` (prefix=3, substring=2, keyword=1), no network |
| Server fetch | `GET /api/search?q=`, debounce **200ms**, `AbortController` ✓, 5 per type |
| GET backend | Queries `beneficiary` (`firstName/lastName/email/username`), `dms` (`name`), `form_definition` (`name/slug`); `enforce` per entity + `resolveOfficeScope` (forms unscoped) |
| POST backend | `globalSemanticSearch` (embeddings + pgvector `search_index`), rate-limit 10/min, ACL `ai:*` — **the client does not call it** |
| Cache | **Does not exist** today |
| Recents | `hooks/useRecentItems.ts` (localStorage `ga10-recent-items`, event `ga10:recent-updated`, max 10) — **exists but is not wired into the palette** |

### Technical validations performed

The real state of the system was validated against the code before planning. Confirmed
findings that drive the design:

- **Beneficiaries:** the `beneficiary` model has no `name` field; the name is composed of
  `firstName + lastName`. Search covers `firstName/lastName/email/username`.
- **Documents:** the model is `dms`, with the title in the `name` field.
- **Forms:** the model is `form_definition`, searchable by `name` + `slug`.
- **Roles / ACL:** the real roles are `super_admin`, `admin`, `editor`, `viewer`, `auditor`,
  `developer` (there is no `supervisor`). The semantic mode is already gated by Casbin `ai:*`:
  that ACL is reused, without hardcoding role lists.
- **Recents:** `useRecentItems` already exists (localStorage, max 10); it is reused, not
  reimplemented.
- **Client/server boundary:** importing `NAV_ITEMS` from `@/server/config/nav` into the
  client would break the `'use client'` boundary. The single source must be a
  **client-safe** module (see Phase 2).
- **Reports:** the current GET does not cover reports (there is no report model in the
  searched Tier 1 schema). Treated as a conditional addition via the provider registry
  (Phase 6).

---

## ⚠️ CRITICAL 1 — The cache key must include the permission scope

The GET applies `resolveOfficeScope` + `enforce` per user. A cache keyed only by
`tenant:query` **would leak results across users**: an office-scoped user would receive an
admin's cached results (cross-tenant/cross-office data leak).

**Rule:** the cache key must incorporate the effective authorization dimension, e.g.
`search:v1:{officeScopeKey}:{rolesHash}:{q}`, where `officeScopeKey` is the result of
`resolveOfficeScope` (e.g. `all` for admin, or the `officeId`/list for scoped). Never cache
with a key that does not distinguish what the user is allowed to see.

## ⚠️ CRITICAL 2 — A btree index does NOT speed up `contains` (`ILIKE '%q%'`)

The current search uses `contains` (substring, `ILIKE '%q%'`). A btree `@@index([name])`
**is useless** for leading-wildcard patterns. There are two valid paths:

- **Option A — Prefix (recommended for typeahead):** change `contains` to `startsWith`
  (`ILIKE 'q%'`). A btree index on `LOWER(col)` (or `text_pattern_ops`) **does** speed this
  up. It is the natural behavior of an autocomplete (Algolia is prefix-first), cheaper and
  without extensions. Limitation: it won't find mid-word matches.
- **Option B — Trigram (fuzzy/substring):** keep `contains` but create
  `GIN (col gin_trgm_ops)` indexes with the `pg_trgm` extension (`CREATE EXTENSION IF NOT
  EXISTS pg_trgm`). Supports substring and typos, at higher write/storage cost.

**Recommendation:** start with **Option A (prefix + btree)** for names/titles/slug — it
covers 90% of the typeahead case at minimal cost. Leave trigram as a future improvement only
if mid-word search is requested. This decision is confirmed in Phase 3.

---

## Base architecture — Search Providers (from Phase 3)

Instead of coding each entity inline inside the GET (today: three `beneficiary` / `dms` /
`form_definition` blocks with copy-pasted `enforce` + scope + map), a **search providers**
abstraction is introduced **from the start**. Each searchable entity is declared once as a
provider and the GET handler simply iterates over the registry.

**Contract (client-safe metadata + server resolver):**

```ts
// src/server/lib/search/types.ts
export interface SearchProvider {
  type: 'beneficiary' | 'document' | 'form' | 'report' // entity key
  permission: string                                    // e.g. 'beneficiary:read'
  // builds the Prisma where, respecting the already-resolved scope
  buildQuery(args: { q: string; scope: OfficeScope; limit: number }): Promise<SearchHit[]>
}
```

- The GET does: `resolveOfficeScope` → filter providers by `enforce(roles, p.permission)`
  → `Promise.all(providers.map(p => p.buildQuery(...)))` → group by `type`.
- **Adding a new entity = adding a provider file and registering it**, without touching the
  core search logic (neither cache, ranking, nor handler). This is what enables Phase 6
  (reports) and any future entity without rewriting the core.
- Ranking, cache and telemetry operate **over the aggregated result** of the providers, so
  they are cross-cutting and are not reimplemented per entity.

**Benefit:** scalability and maintainability without increasing initial complexity — the
first implementation already registers the 3 existing providers with the same code that is
inline today.

---

## 3. Phases

Order: from lowest to highest risk; pure frontend first (immediate value, no DB changes).

### Phase 1 — Palette UX (pure frontend, no network)

**Goal:** useful empty state, loading feedback and readable results. Zero network cost.

- **Recents:** wire `useRecentItems` into the palette's empty state (reuse the hook; do not
  reimplement localStorage). Record visits with `trackRecentItem` when navigating from the
  palette.
- **Quick access:** tiles to the most-used sections. **Decision:** derive the list from the
  single nav source (Phase 2) and filter it by the **same permission logic the `AppShell`
  sidebar already uses** (ACL-aware), instead of role-hardcoded lists (avoids the
  nonexistent `supervisor` role). If Phase 2 is not yet in place, use `NAVIGATION_ITEMS`
  provisionally.
- **Loading indicator:** fix the current bug where `noMatches` is shown while the fetch is
  in flight. Show a loader (three dots) during debounce + fetch.
- **Grouped results:** by type (Beneficiaries / Documents / Forms), with icon, per-entity
  color badge and subtitle (metadata already returned by the GET).
- **Term highlight:** mark the match with `<mark>`/`<span>` via a client-side regex (zero
  network cost); escape the input so it doesn't break the regex.
- **Keyboard:** ↑↓ navigate, ↵ open, Esc close, ⌘K toggle (verify what exists and complete
  what's missing).
- **Advanced relevance ranking:** replace the flat `scoreMatch` (prefix=3, substring=2,
  keyword=1) with a composite score with explicit priority:
  **(1) exact match** of the term with the primary field (max boost) →
  **(2) prefix** (`startsWith`) → **(3) substring** → with tie-breaks by **recency**
  (items in `useRecentItems` rank higher) and **frequency** (visit count, see Phase 7
  telemetry / local counter). The resulting order is stable and applied cross-cuttingly over
  the aggregated provider result (not per entity). Keep the scoring pure and testable (pure
  function `rankResults(hits, { q, recents, freq })`).
- **Lightweight client cache:** memoize GET responses on the client by normalized `query`
  (in-memory component map or `useRef`, short TTL ~30s, cap ~20 entries LRU) so that going
  back/re-typing an already-run search does not re-trigger the network. It complements the
  server Redis cache (Phase 3) and is invalidated when the palette closes.
- **Quick per-entity filters:** parse scope prefixes in the input —
  `b:` beneficiaries, `d:` documents, `f:` forms (and `r:` reports once it exists, Phase 6).
  When a prefix is detected, strip it from the effective term and pass `types=[...]` to the
  GET to query **only** those providers (better precision and less load). Show a chip for the
  active filter and allow clearing it with ⌫.

**Files:** `components/CommandPalette.tsx` (+ new co-located subcomponents if it grows),
`hooks/useRecentItems.ts` (consume only), new `lib/search/rank.ts` (pure ranking function),
new `lib/search/client-cache.ts` (client-side LRU memo).
**Risk:** low. **Depends on:** nothing (Phase 2 improves it but does not block it).

### Phase 2 — Single nav source (client-safe)

**Goal:** remove the duplication between `navigation-items.ts` (client) and
`navigation.tools.ts` (server) without breaking the boundary.

- **Decision:** create an **isomorphic/client-safe** module of nav constants (no imports
  from `@/server/*`), e.g. `packages/shared/src/nav.ts` or `src/lib/nav.ts`. Both the palette
  (client) and `navigation.tools.ts` (server) import it. Do **not** import from
  `@/server/config` into the client.
- Keep per-item metadata: `id`, `labelKey` (i18n), `path`, `icon`, and optionally the
  `permission`/entity for the quick-access ACL filtering.

**Files:** new `src/lib/nav.ts` (or `packages/shared`), `components/CommandPalette/navigation-items.ts`,
`server/ai/tools/navigation.tools.ts`.
**Risk:** low-medium (touches a server consumer). **Depends on:** nothing. **Enables:** the
ACL-aware quick-access of Phase 1.

### Phase 3 — GET performance (indexes + cache)

**Goal:** make every keystroke (post-debounce) neither a sequential scan nor a DB hit on
repeated queries.

- **Indexes (see ⚠️ CRITICAL 2):** confirm Option A (prefix + btree over `LOWER(col)`)
  for `beneficiary.firstName/lastName/email`, `dms.name`, `form_definition.name/slug`.
  Prisma migration with `CREATE INDEX CONCURRENTLY`. If Option B is decided, add `pg_trgm`
  + GIN instead.
- **Cache (see ⚠️ CRITICAL 1):** reuse the **existing Redis client** (already used by the
  rate-limiter) instead of adding `lru-cache`. Short TTL (30–60s). Key that includes the
  permission scope. Slightly stale results are acceptable in a typeahead.
- **Search providers (see "Base architecture"):** refactor the GET so that the 3 inline
  blocks become registered providers; the handler iterates the registry, filters by `enforce`
  and aggregates. This is done **in this phase** (not in 6) because cache, ranking and
  `types` operate over the registry's aggregated result.
- **`types` filter:** the GET accepts `?types=beneficiary,form` (fed by the quick filters
  `b:`/`d:`/`f:` from Phase 1) and queries only those providers.
- **Limits:** lower from 5 to 3 per type in the fast GET.
- **Parallelism:** ensure per-provider queries run in `Promise.all`.
- **Min-length:** keep ≥2 chars (evaluate ≥3 for large entities).

**Files:** `app/api/search/route.ts`, `prisma/schema.prisma` + new migration,
new `src/server/lib/search/` (`types.ts`, per-entity providers, `registry.ts`),
new `src/server/lib/search-cache.ts` (Redis wrapper).
**Risk:** medium (migration + cache correctness + provider refactor). **Depends on:** nothing.

### Phase 4 — Opt-in semantic mode (wire up the existing POST)

**Goal:** expose `globalSemanticSearch` on demand, with no per-keystroke cost.

- **Gating decision:** reuse the existing ACL. The POST already does
  `enforce(roles, 'ai:*', 'read')` + rate-limit; the client shows the pill only if the user
  has that permission (check via the already-available session/roles) and, on a 403, degrade
  with a toast. Do **not** hardcode `['admin','supervisor']`.
- "✦ Semantic search" pill + ⌘⇧K shortcut; the POST is called **only** when explicitly
  activated (not on every key) → embeddings cost O(1 per activation).

**Files:** `components/CommandPalette.tsx`, `lib/api/search` (client), no logic changes in
`app/api/search/route.ts` (already gated).
**Risk:** medium. **Depends on:** Phase 1 (grouped results rendering is reused).

### Phase 5 — i18n + accessibility

- All new strings via `useTranslations` (DB-first: `messages/en.json` + `pnpm i18n:sync` to
  the 7 languages).
- ARIA roles for the listbox/option, `aria-activedescendant`, managed focus, RTL support.

**Risk:** low. **Depends on:** Phases 1 and 4 (the strings originate there).

### Phase 6 — (Conditional) Reports and new entities in search

**Goal:** fulfill the "search reports" requirement.

- **Decision:** depends on a searchable report model existing in this branch (e.g.
  `report_template_v2`). If it exists, **register a new provider** (`report`) in the Phase 3
  registry with its `permission`/scope, `buildQuery` and `href`, plus the `r:` quick prefix.
  Thanks to the provider architecture, the **core logic is not touched** (cache, ranking,
  telemetry apply automatically).
- If the model is not available, it is out of scope and documented as pending.

**Risk:** low-medium (only registering a provider; depends on model availability).
**Depends on:** Phase 3 (registry + indexes/cache must cover the new entity).

### Phase 7 — Search telemetry and analytics

**Goal:** measure how the search is used to guide improvements (what is searched, what
returns no results, how much the expensive mode is used) without degrading performance or
leaking PII.

- **Events to record:**
  - `search.query` — **normalized/hashed** term (no PII in clear), result count, latency,
    active `types` (quick filters), whether it came from cache.
  - `search.empty` — searches with **0 results** (signal of coverage or index gaps).
  - `search.semantic_used` — semantic mode activations (⌘⇧K / pill) and their cost.
  - `search.result_selected` — position/rank of the opened item (feeds the Phase 1 ranking:
    recency/frequency).
- **Implementation:** reuse the project's existing telemetry/analytics infra (do not
  introduce a new SDK); emit from the server for the GET/POST and a lightweight client event
  for the selection. **Fire-and-forget**, off the critical response path.
- **Privacy:** never record the term in clear alongside user identifiers; respect the
  permission scope (do not log results, only counts/metadata).

**Files:** `app/api/search/route.ts` (server emission), `components/CommandPalette.tsx`
(selection event), existing telemetry wrapper.
**Risk:** low. **Depends on:** Phase 3 (providers/handler) and Phase 1 (result selection).

---

## 4. PR slicing (with explicit dependencies)

| PR | Content | Depends on | Risk |
|----|---------|-----------|------|
| **PR1** | Phase 1 (UX: recents + quick-access + loading + groups + highlight + ranking + client cache + `b:`/`d:`/`f:` filters) | — | Low |
| **PR2** | Phase 2 (client-safe single nav source) | — (independent of PR1) | Low |
| **PR3** | Phase 3 (provider registry + indexes + cache + `types` + limits) | — (backend only) | Medium |
| **PR4** | Phase 4 (opt-in semantic) | **PR1** (reuses grouped rendering) | Medium |
| **PR5** | Phase 5 (i18n + a11y) | **PR1 and PR4** (consolidates the strings both create) | Low |
| **PR6** | Phase 6 (reports, conditional — register `report` provider) | **PR3** (registry/cache/indexes) + report model available | Low-medium |
| **PR7** | Phase 7 (telemetry: query/empty/semantic/selection) | **PR3** (handler/providers) + **PR1** (selection) | Low |

Dependency note: PR1's ACL-aware quick-access is cleaner if **PR2** already exists (single
source); if PR1 goes first, use `NAVIGATION_ITEMS` provisionally and migrate when PR2 merges.
PR4 and PR5 share i18n strings: if done in parallel, coordinate the keys so they aren't
duplicated.

---

## 5. Cost/efficiency strategies (summary)

| Strategy | Implementation | Effect |
|----------|----------------|--------|
| Debounce 200ms + AbortController | Already exists | ✓ no changes |
| Scoped Redis cache (⚠️ CRITICAL 1) | TTL 30–60s, key with office-scope+roles | repeated ones don't hit DB |
| Lightweight client cache | LRU memo ~20 entries, TTL ~30s, per query | re-type/back doesn't re-fire network |
| Quick per-entity filters | `b:`/`d:`/`f:`/`r:` → `types=[...]` to GET | fewer providers queried |
| Scoped fields | The GET already limits to name/title/slug/email/username | small queries |
| Correct index (⚠️ CRITICAL 2) | Prefix + btree `LOWER(col)` (or Option B trigram) | scan → index seek |
| Cross-cutting ranking | Pure function over aggregated provider result | better relevance, no DB cost |
| Strict limit | 3 per type (from 5) | smaller payload |
| Semantic on demand | POST only when activating the pill | embeddings cost O(1)/activation |
| Semantic ACL | `enforce('ai:*')` already exists | the expensive mode stays restricted |
| Fire-and-forget telemetry | Off the critical path, counts without PII | measurement with no added latency |

---

## 6. Acceptance checklist

- [ ] Empty state shows quick-access (permission-filtered) and the recents from `useRecentItems`.
- [ ] Results grouped by type with badges and icons.
- [ ] Ranking prioritizes exact > prefix > substring, with tie-break by recency and frequency.
- [ ] Quick filters `b:`/`d:`/`f:` narrow the search to those providers (`types` in the GET).
- [ ] The searched term is highlighted (client-side regex, escaped input).
- [ ] Loading indicator during debounce + fetch (no longer shows "no matches" while loading).
- [ ] Client cache avoids re-firing the network when repeating/returning to a recent query.
- [ ] (Server) cache reduces repeated DB calls **and its key includes the permission scope**.
- [ ] The GET uses the **provider registry**; adding an entity does not touch the core logic.
- [ ] The GET searches only in `firstName/lastName/email/username` (beneficiary), `name` (dms),
      `name/slug` (form_definition); indexes matching the chosen option (prefix or trigram).
- [ ] Semantic mode available only under the `ai:*` ACL and only when activated (⌘⇧K / pill).
- [ ] `navigation-items.ts` and `navigation.tools.ts` share a single **client-safe** source.
- [ ] `AbortController` still cancels stale requests.
- [ ] Telemetry records query (hashed), empty results, semantic usage and selection, no PII.
- [ ] New strings in the 7 languages; accessible listbox (ARIA + keyboard) and RTL.

---

## 7. Risks / decisions made

- **Prefix vs trigram index:** prefix+btree is recommended (cheap typeahead); trigram only if
  substring/fuzzy is requested (see ⚠️ CRITICAL 2).
- **Redis cache vs in-process LRU:** Redis (already in infra, multi-instance safe) over adding
  `lru-cache`. Key with scope (⚠️ CRITICAL 1).
- **Roles:** the real ACL is used (`ai:*`, `enforce`, `resolveOfficeScope`); the nonexistent
  `supervisor` role is not introduced.
- **Search providers from the start:** the registry is adopted in Phase 3 (not in 6) so that
  cache, ranking, `types` filters and telemetry are cross-cutting; the initial cost is low
  (the 3 current inline blocks move as-is into providers).
- **Ranking:** a pure, testable function (exact > prefix > substring + recency/frequency);
  avoids a complex scoring engine while preserving relevance.
- **Client vs server cache:** **both** are used and are complementary — client LRU memo
  (avoids network on repeats) + scoped Redis on the server (avoids cross-user DB hits).
- **Telemetry:** reuses the existing infra, fire-and-forget and with no PII in clear; adds no
  latency to the critical path.
- **Reports:** conditional on the model existing in the branch; added as one more provider
  (Phase 6).

## 8. No changes / out of scope

- The GET's security logic (`enforce` + `resolveOfficeScope`) — already correct.
- The `globalSemanticSearch` service — wired up, not rewritten.
- The embeddings schema (`search_index` / pgvector) — no changes.
