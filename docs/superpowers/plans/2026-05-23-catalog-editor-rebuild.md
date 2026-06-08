# Catalog Editor Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the standalone `/catalogs` editor with a single-screen PrimeReact workbench (tree sidebar + editable items table + AI flows), wired to the existing server layer, porting the prototype in `tmp/catalog editor/`.

**Architecture:** Pages render a shared `<CatalogWorkbench>` client component. Catalogs form a strict tree via a new `catalog.parentCatalogId` (kept in sync with the existing `catalog_dependency` DAG so cascading selects keep working). Items keep `parentItemId`. Inline editing + CRUD go through `lib/api/catalog.ts` → existing/new Route Handlers → services → repository.

**Tech Stack:** Next.js 15 + React 19 + TypeScript strict, Prisma 6/PostgreSQL, PrimeReact, TanStack Query v5, React Hook Form + Zod, next-intl, Vitest + RTL.

**Reference source (port from):** `tmp/catalog editor/` — `app.jsx` (orchestration), `catalog-tree.jsx`, `items-table.jsx`, `item-dialog.jsx`, `ai-modals.jsx`, `app.css` (styles), `i18n.js` (string set). These are vanilla React + PrimeReact via Babel; port their behavior to TS, replacing localStorage data with API calls and `window.LANGS` with `LOCALE_CONFIG`.

**Field mapping (prototype → real):**
- catalog `name` → `name`/`nameTranslations`; `key` → `code`; `icon` → `icon` (new); `parentCatalogId` → `parentCatalogId` (new); tree order → `sortOrder` (new).
- item `value` → `code`; `labels{lang}` → `labelTranslations` (Json); `parentValue` (parent catalog item value) → `parentItemId` (parent catalog item id); `sortOrder` → `sortOrder`.
- languages `window.LANGS` → `LOCALE_CONFIG`/`ALL_LOCALES` from `@/hooks/useCatalogTranslation` (locales: en, es, fr, pt, de, it, ar; `ar` is RTL).

**Conventions to follow:** `.claude/rules/server-layer.md`, `prisma.md`, `react-patterns.md`, `ai-service.md`. All UI strings via `useTranslations('dashboardPages')`. No `any`. Server code never imported by client.

---

## WAVE 0 — Foundation (sequential; blocks everything). Orchestrator runs this directly.

### Task 0.1: Prisma migration — add `parentCatalogId`, `sortOrder`, `icon` to `catalog`

**Files:**
- Modify: `apps/web/prisma/schema.prisma` (model `catalog`, lines ~1000-1038)
- Create: migration via `prisma migrate dev`

- [ ] **Step 1: Edit `catalog` model.** Inside `model catalog { ... }`, after the `feOptions` line add:

```prisma
  parentCatalogId         String?   @map("parent_catalog_id") @db.VarChar(50)
  sortOrder               Int       @default(0) @map("sort_order")
  icon                    String?   @db.VarChar(50)
```

Add the self-relation to the relations block (after `requiredBy ...`):

```prisma
  parentCatalog catalog?  @relation("CatalogTree", fields: [parentCatalogId], references: [id], onDelete: SetNull)
  childCatalogs catalog[] @relation("CatalogTree")
```

Add to the `@@index` block:

```prisma
  @@index([parentCatalogId], map: "catalog_parent_idx")
```

- [ ] **Step 2: Create migration.** Run:

```bash
cd apps/web && pnpm prisma migrate dev --name catalog_tree_parent_sort_icon
```

Expected: migration created under `prisma/migrations/<ts>_catalog_tree_parent_sort_icon/`, applied, client regenerated. If DB is not running, run `docker compose up -d` first (from repo root).

- [ ] **Step 3: Verify client types.** Run:

```bash
cd apps/web && pnpm prisma generate && pnpm exec tsc --noEmit -p tsconfig.json 2>&1 | grep -i catalog | head
```

Expected: no new catalog type errors from the schema change.

- [ ] **Step 4: Commit.**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations
git commit -m "feat(catalogs): add parentCatalogId, sortOrder, icon to catalog"
```

### Task 0.2: Extend Zod schemas for new endpoints

**Files:**
- Modify: `apps/web/src/server/http/schemas/catalog.ts`

- [ ] **Step 1:** Append these schemas before the `export type` block:

```typescript
// Tree: parent + icon now editable on catalogs
export const catalogTreeUpdateSchema = z
  .object({
    parentCatalogId: z.string().uuid().nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    icon: z.string().max(50).nullable().optional(),
  })
  .strict();

export const catalogReorderTreeSchema = z
  .object({
    nodes: z
      .array(
        z.object({
          id: z.string().uuid(),
          parentCatalogId: z.string().uuid().nullable(),
          sortOrder: z.number().int().min(0),
        }),
      )
      .min(1),
  })
  .strict();

export const catalogSuggestItemsSchema = z
  .object({
    catalogId: z.string().uuid(),
    parentItemId: z.string().uuid().optional(),
    count: z.coerce.number().int().min(1).max(20).default(5),
    targetLocales: z.array(z.enum(SUPPORTED_LOCALES)).min(1),
  })
  .strict();

export const catalogSortItemsSchema = z
  .object({
    catalogId: z.string().uuid(),
    hint: z.string().max(300).optional(),
  })
  .strict();
```

- [ ] **Step 2:** Extend `catalogCreateSchema` and `catalogUpdateSchema` to accept the tree fields. Add these three lines inside BOTH `.object({ ... })` (before `.strict()`):

```typescript
    parentCatalogId: z.string().uuid().nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    icon: z.string().max(50).nullable().optional(),
```

- [ ] **Step 3:** Add inferred types to the `export type` block:

```typescript
export type CatalogReorderTreeInput = z.infer<typeof catalogReorderTreeSchema>;
export type CatalogSuggestItemsInput = z.infer<typeof catalogSuggestItemsSchema>;
export type CatalogSortItemsInput = z.infer<typeof catalogSortItemsSchema>;
```

- [ ] **Step 4: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -i "schemas/catalog" | head
git add apps/web/src/server/http/schemas/catalog.ts
git commit -m "feat(catalogs): zod schemas for tree, reorder-tree, ai suggest/sort items"
```

### Task 0.3: Extend `lib/api/catalog.ts` client (types + new functions) — FROZEN CONTRACT

**Files:**
- Modify: `apps/web/src/lib/api/catalog.ts`

- [ ] **Step 1:** Add `parentCatalogId`, `sortOrder`, `icon` to `CatalogRow` (after `officeId`):

```typescript
  parentCatalogId: string | null;
  sortOrder: number | null;
  icon: string | null;
```

- [ ] **Step 2:** Add the tree fields to `CatalogCreateInput` and `CatalogUpdateInput`:

```typescript
  parentCatalogId?: string | null;
  sortOrder?: number;
  icon?: string | null;
```

- [ ] **Step 3:** Append new client functions at the end of the file:

```typescript
// ─── Tree reorder ──────────────────────────────────────────────────────────────

export interface CatalogTreeNode {
  id: string;
  parentCatalogId: string | null;
  sortOrder: number;
}

export async function reorderCatalogTree(nodes: CatalogTreeNode[]): Promise<{ updated: number }> {
  return call('/api/catalogs/reorder-tree', { method: 'PATCH', body: JSON.stringify({ nodes }) }, { csrf: true });
}

// ─── Item reorder (existing endpoint) ───────────────────────────────────────────

export async function reorderItems(
  catalogId: string,
  items: Array<{ id: string; sortOrder: number }>,
): Promise<{ updated: number }> {
  return call('/api/catalogs/reorder', { method: 'PATCH', body: JSON.stringify({ catalogId, items }) }, { csrf: true });
}

// ─── Cross-catalog overlap ──────────────────────────────────────────────────────

export interface CatalogOverlap {
  catalogId: string;
  code: string;
  name: string | null;
  count: number;
  sharedCodes: string[];
}

export async function getCatalogOverlap(catalogId: string): Promise<CatalogOverlap[]> {
  return call(`/api/catalogs/${encodeURIComponent(catalogId)}/overlap`, { method: 'GET' });
}

// ─── AI: suggest items / sort items ─────────────────────────────────────────────

export interface AiSuggestedItem {
  code: string;
  labels: Record<string, string>;
}

export async function aiSuggestItems(input: {
  catalogId: string;
  parentItemId?: string;
  count: number;
  targetLocales: string[];
}): Promise<AiSuggestedItem[]> {
  const res = await call<{ items: AiSuggestedItem[] }>(
    '/api/ai/catalog-suggest-items',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
  return res.items;
}

export async function aiSortItems(input: { catalogId: string; hint?: string }): Promise<string[]> {
  const res = await call<{ orderedIds: string[] }>(
    '/api/ai/catalog-sort-items',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
  return res.orderedIds;
}

export async function aiTranslateLabel(input: {
  catalogId?: string;
  text: string;
  sourceLang: string;
  targetLocales: string[];
  context?: string;
}): Promise<Record<string, string>> {
  const res = await call<{ translations: Record<string, string> }>(
    '/api/ai/catalog-translate',
    { method: 'POST', body: JSON.stringify({ ...input, field: 'label' }) },
    { csrf: true },
  );
  return res.translations;
}
```

Note: `call` is the module-private helper already in this file. If it is not generic, change its signature to `async function call<T>(...)` (it already is per the current file).

- [ ] **Step 4: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -i "lib/api/catalog" | head
git add apps/web/src/lib/api/catalog.ts
git commit -m "feat(catalogs): api client for tree reorder, overlap, AI suggest/sort/translate"
```

### Task 0.4: Shared view-model types for UI

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/components/types.ts`

- [ ] **Step 1:** Create the file:

```typescript
import type { Locale } from '@/hooks/useCatalogTranslation';
import type { CatalogRow, CatalogItemRow } from '@/lib/api/catalog';

export type { CatalogRow, CatalogItemRow };

/** Catalog tree node built client-side from the flat catalog list. */
export interface CatalogTreeNodeVM {
  catalog: CatalogRow;
  itemCount: number;
  children: CatalogTreeNodeVM[];
}

export interface ViewSettings {
  density: 'compact' | 'normal';
  showIds: boolean;
  pinFirstCol: boolean;
  pinLastCol: boolean;
  visibleLanguages: Locale[];
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  density: 'normal',
  showIds: false,
  pinFirstCol: false,
  pinLastCol: true,
  visibleLanguages: ['es', 'en', 'fr'],
};

export const VIEW_SETTINGS_LS_KEY = 'catalog-workbench:view-settings:v1';
```

- [ ] **Step 2: Commit.**

```bash
git add "apps/web/src/app/(dashboard)/catalogs/components/types.ts"
git commit -m "feat(catalogs): shared workbench view-model types"
```

---

## WAVE 1 — Backend (3 parallel agents, disjoint files). Each depends ONLY on Wave 0.

### Task 1.A: Server tree/reorder/overlap (Agent A)

**Files:**
- Modify: `apps/web/src/server/repositories/catalog.repository.ts`
- Modify: `apps/web/src/server/services/catalog.service.ts`
- Create: `apps/web/src/app/api/catalogs/reorder-tree/route.ts`
- Create: `apps/web/src/app/api/catalogs/[id]/overlap/route.ts`
- Test: `apps/web/src/server/services/catalog.service.test.ts` (extend)

- [ ] **Step 1: Repository — extend `CATALOG_SELECT`.** Add `parentCatalogId: true, sortOrder: true, icon: true,` to the `CATALOG_SELECT` const, and add the same three fields to the `CatalogRow` type (`parentCatalogId: string | null; sortOrder: number | null; icon: string | null;`).

- [ ] **Step 2: Repository — order tree by sortOrder.** Change `findAllCatalogs` `orderBy` to `[{ sortOrder: 'asc' }, { name: 'asc' }, { code: 'asc' }]`.

- [ ] **Step 3: Repository — accept tree fields in create/update.** In `createCatalog` data params and body add `parentCatalogId?: string | null; sortOrder?: number; icon?: string | null;` and write them (`parentCatalogId: data.parentCatalogId, sortOrder: data.sortOrder ?? 0, icon: data.icon`). In `updateCatalog` params add the same optional fields and spread conditionally: ``...('parentCatalogId' in data && { parentCatalogId: data.parentCatalogId }), ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }), ...('icon' in data && { icon: data.icon }),``.

- [ ] **Step 4: Repository — add `reorderCatalogTree`.** Append:

```typescript
export async function reorderCatalogTree(
  prisma: PrismaClient,
  nodes: Array<{ id: string; parentCatalogId: string | null; sortOrder: number }>,
): Promise<number> {
  const ops = nodes.map((n) =>
    prisma.catalog.update({
      where: { id: n.id },
      data: { parentCatalogId: n.parentCatalogId, sortOrder: n.sortOrder, updatedAt: Date.now() },
      select: { id: true },
    }),
  );
  const res = await prisma.$transaction(ops);
  return res.length;
}
```

- [ ] **Step 5: Repository — add `findCatalogOverlap`.** Append (raw-safe Prisma query grouping shared item codes across other catalogs):

```typescript
export async function findCatalogOverlap(
  prisma: PrismaClient,
  catalogId: string,
): Promise<Array<{ catalogId: string; code: string; name: string | null; count: number; sharedCodes: string[] }>> {
  const mine = await prisma.catalog_item.findMany({
    where: { catalogId, softDelete: false },
    select: { code: true },
  });
  const myCodes = mine.map((i) => i.code);
  if (myCodes.length === 0) return [];

  const others = await prisma.catalog_item.findMany({
    where: { code: { in: myCodes }, catalogId: { not: catalogId }, softDelete: false },
    select: { code: true, catalogId: true, catalog: { select: { code: true, name: true } } },
  });

  const byCatalog = new Map<string, { code: string; name: string | null; shared: Set<string> }>();
  for (const row of others) {
    let entry = byCatalog.get(row.catalogId);
    if (!entry) {
      entry = { code: row.catalog.code, name: row.catalog.name, shared: new Set() };
      byCatalog.set(row.catalogId, entry);
    }
    entry.shared.add(row.code);
  }
  return [...byCatalog.entries()]
    .map(([cid, e]) => ({ catalogId: cid, code: e.code, name: e.name, count: e.shared.size, sharedCodes: [...e.shared] }))
    .filter((o) => o.count >= 2 || o.count / myCodes.length >= 0.5)
    .sort((a, b) => b.count - a.count);
}
```

- [ ] **Step 6: Service — sync structural parent into `catalog_dependency`.** Add a helper and call it from create/update. Append helper near the dependency section:

```typescript
/**
 * Keep catalog_dependency in sync with the structural tree parent so cascading
 * selects (Ga10FormsSelect, CatalogGraphEngine) keep working.
 * - When the structural parent changes from oldParentId to newParentId, remove
 *   the old structural dependency (only if it equals oldParentId) and add the new.
 */
async function syncStructuralDependency(
  ctx: RequestContext,
  childId: string,
  oldParentId: string | null,
  newParentId: string | null,
): Promise<void> {
  if (oldParentId === newParentId) return;
  if (oldParentId) await removeCatalogDependency(ctx.prisma, childId, oldParentId);
  if (newParentId && newParentId !== childId) {
    await addCatalogDependency(ctx.prisma, childId, newParentId);
  }
}
```

In `createCatalogService`: after `const row = await createCatalog(...)`, add:
```typescript
  if (input.parentCatalogId) await syncStructuralDependency(ctx, row.id, null, input.parentCatalogId);
```
Pass `parentCatalogId/sortOrder/icon` through `dbInput` (they already flow since `dbInput` is `input` minus `sourceLang`).

In `updateCatalogService`: capture `const oldParent = existing.parentCatalogId;` and after `const row = await updateCatalog(...)`, add:
```typescript
  if ('parentCatalogId' in input) {
    await syncStructuralDependency(ctx, id, oldParent, input.parentCatalogId ?? null);
  }
```
Extend `CatalogCreateInput`/`CatalogUpdateInput` interfaces in this file with `parentCatalogId?: string | null; sortOrder?: number; icon?: string | null;`.

- [ ] **Step 7: Service — add `reorderCatalogTreeService` + `getCatalogOverlapService`.** Append:

```typescript
export async function reorderCatalogTreeService(
  ctx: RequestContext,
  nodes: Array<{ id: string; parentCatalogId: string | null; sortOrder: number }>,
): Promise<number> {
  await requireCatalogAdmin(ctx);
  // Re-sync structural dependencies for any node whose parent changed.
  for (const n of nodes) {
    const existing = await findCatalogById(ctx.prisma, n.id);
    if (existing && existing.parentCatalogId !== n.parentCatalogId) {
      await syncStructuralDependency(ctx, n.id, existing.parentCatalogId, n.parentCatalogId);
    }
  }
  const count = await reorderCatalogTree(ctx.prisma, nodes);
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  return count;
}

export async function getCatalogOverlapService(ctx: RequestContext, catalogId: string) {
  await requireCatalogRead(ctx);
  const catalog = await findCatalogById(ctx.prisma, catalogId);
  if (!catalog) throw new NotFoundError(`Catalog ${catalogId} not found`);
  return findCatalogOverlap(ctx.prisma, catalogId);
}
```
Add `reorderCatalogTree, findCatalogOverlap` to the repository import list at the top.

- [ ] **Step 8: Routes.** Create `reorder-tree/route.ts`:

```typescript
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogReorderTreeSchema } from '@/server/http/schemas/catalog';
import { reorderCatalogTreeService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogReorderTreeSchema.parse(raw);
  const updated = await reorderCatalogTreeService(ctx, input.nodes);
  return json({ updated });
});
```

Create `[id]/overlap/route.ts`:

```typescript
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getCatalogOverlapService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const rows = await getCatalogOverlapService(ctx, params.id);
  return json(rows);
}, { csrf: false });
```

- [ ] **Step 9: Test — extend `catalog.service.test.ts`.** Add a test that creating a catalog with `parentCatalogId` creates a `catalog_dependency` row, and changing the parent moves it. Mirror the existing mocking style in that file (read the top of the file first). Run:

```bash
cd apps/web && pnpm vitest run src/server/services/catalog.service.test.ts
```
Expected: PASS.

- [ ] **Step 10: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "catalog.(service|repository)|reorder-tree|overlap" | head
git add apps/web/src/server apps/web/src/app/api/catalogs/reorder-tree "apps/web/src/app/api/catalogs/[id]/overlap"
git commit -m "feat(catalogs): tree reorder + structural dep sync + overlap endpoint"
```

### Task 1.B: AI suggest-items + sort-items (Agent B)

**Files:**
- Modify: `apps/web/src/server/services/catalog-ai.service.ts`
- Create: `apps/web/src/app/api/ai/catalog-suggest-items/route.ts`
- Create: `apps/web/src/app/api/ai/catalog-sort-items/route.ts`

- [ ] **Step 1: Service — add `catalogSuggestItems`.** Append to `catalog-ai.service.ts` (uses existing `llm()`, `logPrompt`, `tryExtractJson`, `LOCALE_NAMES`):

```typescript
export interface CatalogSuggestItemsParams {
  catalogName: string;
  catalogDescription?: string | null;
  parentContext?: string | null; // e.g. 'Parent "Countries" item: bolivia (Bolivia)'
  existingCodes: string[];
  targetLocales: string[];
  count: number;
}

export async function catalogSuggestItems(
  ctx: RequestContext,
  p: CatalogSuggestItemsParams,
): Promise<Array<{ code: string; labels: Record<string, string> }>> {
  const langList = p.targetLocales.map((l) => `${l} (${LOCALE_NAMES[l] ?? l})`).join(', ');
  const avoid = p.existingCodes.length ? `\nAvoid duplicating these existing codes: ${p.existingCodes.slice(0, 40).join(', ')}.` : '';
  const system = `You generate catalog entries. Return ONLY a JSON array. Each element is { "code": "kebab-case-ascii", "labels": { "<locale>": "<label>" } }. Codes are lowercase ASCII with hyphens only. Provide a label for every requested locale. No prose, no markdown.`;
  const user = `Suggest ${p.count} new entries for the catalog "${p.catalogName}"${p.catalogDescription ? ` (${p.catalogDescription})` : ''}.${p.parentContext ? `\n${p.parentContext}` : ''}${avoid}
Locales: ${langList}.
Return: [{"code":"foo-bar","labels":{"en":"Foo Bar","es":"Foo Bar"}}]`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 1500 });
  logPrompt(ctx, {
    feature: 'catalog-suggest-items', model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0, outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1, status: 'ok', input: user, output: result.text,
  });
  const parsed = tryExtractJson(result.text);
  if (!Array.isArray(parsed)) {
    ctx.logger.warn({ preview: result.text.slice(0, 200) }, 'catalog-ai.suggestItems: non-array');
    return [];
  }
  return parsed
    .filter((r): r is { code: string; labels: Record<string, string> } =>
      !!r && typeof r === 'object' && typeof (r as { code?: unknown }).code === 'string')
    .map((r) => ({
      code: String(r.code).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      labels: (r.labels && typeof r.labels === 'object') ? r.labels : {},
    }))
    .slice(0, p.count);
}
```

- [ ] **Step 2: Service — add `catalogSortItems`.** Append:

```typescript
export interface CatalogSortItemsParams {
  catalogName: string;
  catalogDescription?: string | null;
  items: Array<{ id: string; code: string; label: string }>;
  hint?: string | null;
}

export async function catalogSortItems(
  ctx: RequestContext,
  p: CatalogSortItemsParams,
): Promise<string[]> {
  if (p.items.length === 0) return [];
  const system = `You sort catalog entries into the most natural human order (chronological for processes, geographic for regions, alphabetical otherwise). Return ONLY a JSON array of the item ids in the new order, each id exactly once. No prose.`;
  const user = `Catalog "${p.catalogName}"${p.catalogDescription ? ` (${p.catalogDescription})` : ''}.${p.hint ? `\nHint: ${p.hint}` : ''}
Items: ${JSON.stringify(p.items)}
Return: ["id1","id2",...]`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 1500 });
  logPrompt(ctx, {
    feature: 'catalog-sort-items', model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0, outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1, status: 'ok', input: user, output: result.text,
  });
  const parsed = tryExtractJson(result.text);
  const inputIds = new Set(p.items.map((i) => i.id));
  const seen = new Set<string>();
  const ordered: string[] = [];
  if (Array.isArray(parsed)) {
    for (const id of parsed) {
      if (typeof id === 'string' && inputIds.has(id) && !seen.has(id)) { ordered.push(id); seen.add(id); }
    }
  }
  for (const it of p.items) if (!seen.has(it.id)) ordered.push(it.id);
  return ordered;
}
```

- [ ] **Step 3: Routes.** Create `catalog-suggest-items/route.ts`:

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, NotFoundError } from '@/server/http/errors';
import { catalogSuggestItemsSchema } from '@/server/http/schemas/catalog';
import { catalogSuggestItems } from '@/server/services/catalog-ai.service';
import { getCatalogService, listItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogSuggestItemsSchema.parse(raw);
  const catalog = await getCatalogService(ctx, input.catalogId);
  const existing = await listItemsService(ctx, input.catalogId, {});
  let parentContext: string | null = null;
  if (input.parentItemId) {
    const all = await listItemsService(ctx, input.catalogId, {});
    const parent = all.find((i) => i.id === input.parentItemId);
    if (!parent) throw new NotFoundError('parent_item_not_found');
    parentContext = `These are children of item "${parent.code}" (${parent.label ?? parent.code}).`;
  }
  const items = await catalogSuggestItems(ctx, {
    catalogName: catalog.name ?? catalog.code,
    catalogDescription: catalog.description,
    parentContext,
    existingCodes: existing.map((i) => i.code),
    targetLocales: input.targetLocales,
    count: input.count,
  });
  return json({ items });
});
```

Create `catalog-sort-items/route.ts`:

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { catalogSortItemsSchema } from '@/server/http/schemas/catalog';
import { catalogSortItems } from '@/server/services/catalog-ai.service';
import { getCatalogService, listItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogSortItemsSchema.parse(raw);
  const catalog = await getCatalogService(ctx, input.catalogId);
  const items = await listItemsService(ctx, input.catalogId, {});
  const orderedIds = await catalogSortItems(ctx, {
    catalogName: catalog.name ?? catalog.code,
    catalogDescription: catalog.description,
    items: items.map((i) => ({ id: i.id, code: i.code, label: i.label ?? i.code })),
    hint: input.hint,
  });
  return json({ orderedIds });
});
```

- [ ] **Step 4: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "catalog-ai|suggest-items|sort-items" | head
git add apps/web/src/server/services/catalog-ai.service.ts apps/web/src/app/api/ai/catalog-suggest-items apps/web/src/app/api/ai/catalog-sort-items
git commit -m "feat(catalogs): AI suggest-items and sort-items endpoints"
```

### Task 1.C: i18n keys (Agent C)

**Files:**
- Modify: `apps/web/messages/es.json` (under `dashboardPages.catalogs`)
- Modify: `apps/web/messages/en.json` (under `dashboardPages.catalogs`)

- [ ] **Step 1:** Under `dashboardPages.catalogs` in BOTH files, add a `workbench` object with these keys (translate values per file). Use the prototype `tmp/catalog editor/i18n.js` `es`/`en` dictionaries as the source of wording. Keys to add:

```
workbench.appTitle, workbench.appSubtitle, workbench.newRootCatalog, workbench.addChildCatalog,
workbench.addItem, workbench.edit, workbench.delete, workbench.duplicate, workbench.save, workbench.cancel,
workbench.create, workbench.search, workbench.parent, workbench.value, workbench.code, workbench.key,
workbench.name, workbench.description, workbench.icon, workbench.actions, workbench.labels,
workbench.language, workbench.languages, workbench.filterByParent, workbench.all, workbench.noItems,
workbench.noCatalog, workbench.noCatalogHint, workbench.aiFillRow, workbench.aiFillAll, workbench.aiTranslateAll,
workbench.aiSuggestItems, workbench.aiSort, workbench.aiRunning, workbench.aiCompleted, workbench.aiSuggested,
workbench.duplicateInCatalog, workbench.duplicateAcrossCatalogsTitle, workbench.duplicateAcrossCatalogsBody,
workbench.overlapBannerTitle, workbench.overlapShares, workbench.overlapReview, workbench.aiFrom, workbench.aiTo,
workbench.aiOverwrite, workbench.aiHowMany, workbench.aiApply, workbench.aiGenerate, workbench.aiGenerateAgain,
workbench.aiSelectedOf, workbench.confirmDeleteCatalog, workbench.confirmDeleteCatalogTitle, workbench.confirmDeleteItem,
workbench.confirmDeleteItemTitle, workbench.deletedCatalog, workbench.deletedItem, workbench.createdCatalog,
workbench.createdItem, workbench.updatedCatalog, workbench.updatedItem, workbench.rootCatalog, workbench.parentCatalog,
workbench.catalogDetails, workbench.itemDetails, workbench.requiredValue, workbench.parentRequired, workbench.density,
workbench.compact, workbench.normal, workbench.showIds, workbench.pinValueCol, workbench.pinActionsCol,
workbench.viewSettings, workbench.addParent, workbench.missing, workbench.itemsLabel, workbench.aiHint,
workbench.subCatalogs, workbench.clone, workbench.import, workbench.export, workbench.dependencies,
workbench.manage, workbench.clearSort, workbench.sortedByManualDisabled, workbench.noResults
```

Example (`es.json`): `"appTitle": "Editor de Catálogos"`, `"missing": "faltantes"`, `"aiFillRow": "Completar idiomas faltantes"`, etc. (`en.json`): `"appTitle": "Catalog Editor"`, `"missing": "missing"`, `"aiFillRow": "Fill missing languages"`.

- [ ] **Step 2: Validate JSON + key parity.** Run:

```bash
cd apps/web && node -e "const a=require('./messages/es.json').dashboardPages.catalogs.workbench, b=require('./messages/en.json').dashboardPages.catalogs.workbench; const ak=Object.keys(a).sort(), bk=Object.keys(b).sort(); console.log('es',ak.length,'en',bk.length); const miss=ak.filter(k=>!bk.includes(k)).concat(bk.filter(k=>!ak.includes(k))); console.log('mismatch:', miss);"
```
Expected: equal counts, `mismatch: []`.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/messages/es.json apps/web/messages/en.json
git commit -m "feat(catalogs): i18n keys for catalog workbench"
```

---

## WAVE 2 — UI leaf components (3 parallel agents). Depend on Wave 0 (types + client). Style via a shared CSS module created here by Agent D first, then D/E/F use it.

> All components: `'use client'`, named export, file = component name, strings via `useTranslations('dashboardPages')` key prefix `catalogs.workbench`, languages from `LOCALE_CONFIG`/`ALL_LOCALES` (`@/hooks/useCatalogTranslation`). Port behavior from the named prototype file. Use the provided props interfaces verbatim so the orchestrator can wire them in Wave 3.

### Task 2.D: CatalogTree + CatalogDialog + styles (Agent D)

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/components/catalog-workbench.module.css`
- Create: `apps/web/src/app/(dashboard)/catalogs/components/CatalogTree.tsx`
- Create: `apps/web/src/app/(dashboard)/catalogs/components/CatalogDialog.tsx`
- Test: `apps/web/src/app/(dashboard)/catalogs/components/CatalogTree.test.tsx`

- [ ] **Step 1: Styles.** Port `tmp/catalog editor/app.css` into `catalog-workbench.module.css`, scoping classes to the workbench (drop the global `body`/boot-splash rules; keep `.app-shell`, `.app-topbar`, `.app-sidebar`, sidebar tree, items table, dialog form, lang rows, overlap banner, missing-pill, cell styles). Convert to CSS-module class names (camelCase or keep kebab via `styles['app-shell']`). Keep the Lara-light look (the app already loads a PrimeReact theme globally).

- [ ] **Step 2: `CatalogTree.tsx`.** Port `catalog-tree.jsx`. Props:

```typescript
interface CatalogTreeProps {
  catalogs: CatalogRow[];           // flat list
  selectedCatalogId: string | null;
  onSelect: (id: string) => void;
  onAddRoot: () => void;
  onAddChild: (parentId: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onReorder: (nodes: { id: string; parentCatalogId: string | null; sortOrder: number }[]) => void;
  footer?: React.ReactNode;
}
```
Build the nested tree from `parentCatalogId` (root = null); order children by `sortOrder`. Use PrimeReact `Tree` with `dragdropScope`, `selectionMode="single"`, expand-all default, `nodeTemplate` showing catalog name (resolve display name = `name ?? code`), item count, and hover actions (add child / edit / delete). Icons: `pi ${catalog.icon || 'pi-folder'}`. On `onDragDrop`, flatten the new tree to `{id, parentCatalogId, sortOrder}` (sortOrder = index*10 per sibling group) and call `onReorder`. Item counts: derive from a `Map<catalogId, count>` passed via a `itemCounts?: Record<string,number>` prop — ADD that prop; the workbench supplies counts from `_count.items` on each `CatalogRow`. (Adjust props: add `itemCounts?: Record<string, number>`; default to `catalog._count.items`.)

- [ ] **Step 3: `CatalogDialog.tsx`.** Port `item-dialog.jsx`'s `CatalogDialog`. Use React Hook Form + Zod (per react-patterns rule). Props:

```typescript
interface CatalogDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: Partial<CatalogRow> & { parentCatalogId?: string | null };
  parentOptions: { label: string; value: string; icon: string | null }[];
  onClose: () => void;
  onSave: (data: {
    code: string; name: string; nameTranslations?: Record<string, string>;
    description?: string; parentCatalogId: string | null; icon: string;
  }) => void;
}
```
Fields: name (text), code (kebab-case sanitized; readonly in edit mode — code is immutable per existing settings panel), description (textarea), parent (Dropdown of `parentOptions` + root option), icon (Dropdown of the prototype's `iconOptions` list). On submit call `onSave`. Validation: name + code required; show inline errors with i18n.

- [ ] **Step 4: Test `CatalogTree.test.tsx`.** Render with two catalogs (parent + child via `parentCatalogId`), assert the child renders nested and clicking a node calls `onSelect` with its id. Run:

```bash
cd apps/web && pnpm vitest run "src/app/(dashboard)/catalogs/components/CatalogTree.test.tsx"
```
Expected: PASS.

- [ ] **Step 5: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "CatalogTree|CatalogDialog" | head
git add "apps/web/src/app/(dashboard)/catalogs/components/CatalogTree.tsx" "apps/web/src/app/(dashboard)/catalogs/components/CatalogDialog.tsx" "apps/web/src/app/(dashboard)/catalogs/components/catalog-workbench.module.css" "apps/web/src/app/(dashboard)/catalogs/components/CatalogTree.test.tsx"
git commit -m "feat(catalogs): CatalogTree + CatalogDialog + workbench styles"
```

### Task 2.E: ItemsTable + ItemDialog (Agent E)

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/components/ItemsTable.tsx`
- Create: `apps/web/src/app/(dashboard)/catalogs/components/ItemDialog.tsx`
- Test: `apps/web/src/app/(dashboard)/catalogs/components/ItemsTable.test.tsx`

- [ ] **Step 1: `ItemsTable.tsx`.** Port `items-table.jsx`. Props:

```typescript
interface ItemsTableProps {
  catalog: CatalogRow;
  items: CatalogItemRow[];
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];      // items of the parent catalog (for parent column)
  visibleLanguages: Locale[];
  density: 'compact' | 'normal';
  showIds: boolean;
  pinFirstCol: boolean;
  pinLastCol: boolean;
  search: string; onSearch: (v: string) => void;
  parentFilter: string | null; onParentFilter: (v: string | null) => void; // parentItemId
  overlap: Record<string, string[]>;  // itemCode -> other catalog names sharing it
  aiBusyItemId: string | null; aiBusyGlobal: boolean; aiBusySort: boolean;
  onUpdate: (item: CatalogItemRow) => void;          // inline edit (code/parentItemId/labels)
  onSetSortOrder: (itemId: string, position: number) => void;
  onEdit: (item: CatalogItemRow) => void;
  onDelete: (item: CatalogItemRow) => void;
  onDuplicate: (item: CatalogItemRow) => void;
  onAddItem: () => void;
  onAiFillRow: (item: CatalogItemRow) => void;
  onAiFillAll: () => void;
  onAiTranslateAll: () => void;
  onAiSuggest: () => void;
  onAiSort: () => void;
  onReorderRows: (ordered: CatalogItemRow[]) => void;
  visibleLanguageOptions: { label: string; value: Locale }[];
  onVisibleLanguagesChange: (langs: Locale[]) => void;
}
```
Map prototype concepts: `value`→`code` (column header = `code` key), `labels[code]`→`labelTranslations?.[locale]`, parent column uses `parentItemId` resolved against `parentItems` (display `label ?? code`); editor is a Dropdown of `parentItems`. Language columns iterate `visibleLanguages` using `LOCALE_CONFIG[locale]` for flag/name/dir; missing-count pill per language. `#` column edits sortOrder via `onSetSortOrder`. Keep cell edit (`editMode="cell"`), striped rows, removable sort, row reorder when no column sort, the drag-to-pan horizontal scroll effect, AI toolbar (fill-all/translate-all/sort/suggest) and per-row AI button. Inline edit complete → build the updated `CatalogItemRow` and call `onUpdate`.

- [ ] **Step 2: `ItemDialog.tsx`.** Port `item-dialog.jsx`'s `ItemDialog` with RHF+Zod. Props:

```typescript
interface ItemDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: Partial<CatalogItemRow> & { parentItemId?: string | null };
  catalog: CatalogRow;
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];
  existingCodes: string[];               // codes in this catalog (excluding the one being edited)
  crossCatalog: Map<string, string[]>;   // code -> other catalog names
  aiBusy: boolean;
  onClose: () => void;
  onSave: (data: { code: string; parentItemId: string | null; labelTranslations: Record<string, string> }) => void;
  onAiFill: (snapshot: { code: string; labelTranslations: Record<string, string> }, merge: (r: Record<string, string>) => void, onlyLocales?: Locale[], overwrite?: boolean) => void;
}
```
Fields: code (kebab sanitized; required; live duplicate validation in-catalog blocks, cross-catalog warns), parent item Dropdown (required if `parentCatalog`), one input per locale (`ALL_LOCALES`) with flag/name/dir + a per-locale AI fill button (calls `onAiFill` with `[locale], overwrite=true`). Footer has a "fill missing languages" AI button in edit mode.

- [ ] **Step 3: Test `ItemsTable.test.tsx`.** Render with 2 items and `visibleLanguages=['es','en']`; assert both codes render and the per-language missing pill shows the count of items lacking that locale. Run:

```bash
cd apps/web && pnpm vitest run "src/app/(dashboard)/catalogs/components/ItemsTable.test.tsx"
```
Expected: PASS.

- [ ] **Step 4: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "ItemsTable|ItemDialog" | head
git add "apps/web/src/app/(dashboard)/catalogs/components/ItemsTable.tsx" "apps/web/src/app/(dashboard)/catalogs/components/ItemDialog.tsx" "apps/web/src/app/(dashboard)/catalogs/components/ItemsTable.test.tsx"
git commit -m "feat(catalogs): ItemsTable + ItemDialog"
```

### Task 2.F: AI modals + overlap banner (Agent F)

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/components/AiTranslateAllModal.tsx`
- Create: `apps/web/src/app/(dashboard)/catalogs/components/AiSuggestItemsModal.tsx`
- Create: `apps/web/src/app/(dashboard)/catalogs/components/OverlapBanner.tsx`

- [ ] **Step 1: `AiTranslateAllModal.tsx`.** Port `ai-modals.jsx`'s `AiTranslateAllModal`. Props:

```typescript
interface AiTranslateAllModalProps {
  open: boolean;
  items: CatalogItemRow[];
  defaultFrom: Locale; defaultTo: Locale;
  onClose: () => void;
  onApply: (toLang: Locale, mapping: Record<string, string>) => void; // itemId -> translated label
  translate: (input: { text: string; sourceLang: Locale; targetLocales: Locale[] }) => Promise<Record<string, string>>;
}
```
from/to Dropdowns (LOCALE_CONFIG), overwrite checkbox, source/missing counts. On run: for each item with a source label and (overwrite || missing target), call `translate` per item (sequential) and build `mapping[itemId] = result[toLang]`; then `onApply`. Source label = `item.labelTranslations?.[fromLang]`.

- [ ] **Step 2: `AiSuggestItemsModal.tsx`.** Port `ai-modals.jsx`'s `AiSuggestionsModal`. Props:

```typescript
interface AiSuggestItemsModalProps {
  open: boolean;
  catalog: CatalogRow;
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];
  initialParentItemId: string | null;
  targetLocales: Locale[];
  onClose: () => void;
  onApply: (items: { code: string; parentItemId: string | null; labelTranslations: Record<string, string> }[]) => void;
  suggest: (input: { parentItemId?: string; count: number; targetLocales: Locale[] }) => Promise<{ code: string; labels: Record<string, string> }[]>;
}
```
Parent-item Dropdown (when `parentCatalog`), count InputNumber, Generate → `suggest`, checkbox-select results, Apply → `onApply` mapping `labels`→`labelTranslations` and `parentItemId`.

- [ ] **Step 3: `OverlapBanner.tsx`.** Props:

```typescript
interface OverlapBannerProps {
  overlaps: { catalogId: string; name: string | null; code: string; count: number }[];
  onOpenCatalog: (id: string) => void;
}
```
Render the prototype's overlap banner (info icon + clickable catalog chips). Return `null` when empty.

- [ ] **Step 4: Typecheck + commit.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "AiTranslateAllModal|AiSuggestItemsModal|OverlapBanner" | head
git add "apps/web/src/app/(dashboard)/catalogs/components/AiTranslateAllModal.tsx" "apps/web/src/app/(dashboard)/catalogs/components/AiSuggestItemsModal.tsx" "apps/web/src/app/(dashboard)/catalogs/components/OverlapBanner.tsx"
git commit -m "feat(catalogs): AI translate-all + suggest-items modals + overlap banner"
```

---

## WAVE 3 — Integration (orchestrator, sequential). Depends on Waves 0-2.

### Task 3.1: CatalogWorkbench orchestration

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/components/CatalogWorkbench.tsx`

- [ ] **Step 1:** Build the shell, porting `app.jsx`'s `App`. Use TanStack Query:
  - `useQuery(['catalogs'], listCatalogs)` → flat list; build tree client-side.
  - `useQuery(['catalog-items', selectedId], () => listItems(selectedId))` enabled when selected.
  - `useQuery(['catalog-overlap', selectedId], () => getCatalogOverlap(selectedId))` enabled when selected.
  - Mutations: createCatalog/updateCatalog/deleteCatalog, createItem/updateItem/deleteItem, reorderItems, reorderCatalogTree — each invalidates the relevant keys.
  - View settings via `useState` seeded from `localStorage[VIEW_SETTINGS_LS_KEY]`, persisted on change.
  - Selection: prop `selectedId` initial; `onSelect` does `router.push('/catalogs/'+id)`.
  - AI handlers: `aiFillRow`/`aiFillDialog` use `aiTranslateLabel`; `aiFillAll` loops; `applyTranslateAll`, `applySuggestions` map back to API mutations; `aiSort` calls `aiSortItems` then `reorderItems`.
  - `duplicateItem`: create item with `code+'-copy'` (dedup), copy labelTranslations/parentItemId, sortOrder=max+10.
  - Render top bar (title + counts + Import/Export/Clone buttons + Dependencies menu), `<CatalogTree>` (with view-settings footer), main panel with breadcrumb/stats/`<OverlapBanner>`/`<ItemsTable>`, and all dialogs/modals.
  - Wire `CatalogExportDialog`, `CatalogImportDialog` (existing in `@/components/catalog/`) for the Export/Import buttons; Clone via `fetch('/api/catalogs/clone')` like the old detail page; Dependencies via a small dialog reusing `addDependency`/`removeDependency`/`listCatalogs`.
- Props interface: `interface CatalogWorkbenchProps { selectedId?: string }`.

- [ ] **Step 2: Typecheck.**

```bash
cd apps/web && pnpm exec tsc --noEmit 2>&1 | grep -iE "CatalogWorkbench" | head
```
Expected: clean.

- [ ] **Step 3: Commit.**

```bash
git add "apps/web/src/app/(dashboard)/catalogs/components/CatalogWorkbench.tsx"
git commit -m "feat(catalogs): CatalogWorkbench orchestration"
```

### Task 3.2: Wire pages + remove old UI

**Files:**
- Replace: `apps/web/src/app/(dashboard)/catalogs/page.tsx`
- Replace: `apps/web/src/app/(dashboard)/catalogs/[id]/page.tsx`
- Delete: `apps/web/src/app/(dashboard)/catalogs/catalog-list-client.tsx`
- Delete: `apps/web/src/app/(dashboard)/catalogs/new/page.tsx`
- Delete: `apps/web/src/app/(dashboard)/@modal/(.)catalogs/new/page.tsx` (and empty parent dirs)

- [ ] **Step 1:** `page.tsx`:

```tsx
'use client';
import { CatalogWorkbench } from './components/CatalogWorkbench';
export default function CatalogsPage() {
  return <CatalogWorkbench />;
}
```

- [ ] **Step 2:** `[id]/page.tsx`:

```tsx
'use client';
import { useParams } from 'next/navigation';
import { CatalogWorkbench } from '../components/CatalogWorkbench';
export default function CatalogDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <CatalogWorkbench selectedId={id} />;
}
```

- [ ] **Step 3:** Delete the three old files and any now-empty `new/` and `@modal/(.)catalogs/` dirs. Verify nothing else imports them:

```bash
cd apps/web && grep -rn "catalog-list-client\|(.)catalogs/new\|catalogs/new" src --include=*.tsx --include=*.ts | grep -v node_modules
```
Expected: no references (other than removed files). Fix any stragglers.

- [ ] **Step 4: Commit.**

```bash
git add -A "apps/web/src/app/(dashboard)/catalogs" "apps/web/src/app/(dashboard)/@modal"
git commit -m "feat(catalogs): wire workbench pages, remove legacy list/detail/new UI"
```

### Task 3.3: AGENTS.md + full verification

**Files:**
- Create: `apps/web/src/app/(dashboard)/catalogs/AGENTS.md`

- [ ] **Step 1:** Create the directory `AGENTS.md` describing the new structure (page → `<CatalogWorkbench>`, `components/` files and their responsibilities, data model note about `parentCatalogId`↔`catalog_dependency` sync). Use the `new-agents-md` skill if available.

- [ ] **Step 2: Full verification (must be green).**

```bash
cd /home/abel/Documents/tutator-dev/gallium/gallium-10
pnpm -w typecheck
pnpm -w lint
pnpm --filter @ga10/web test -- run src/server/services/catalog.service.test.ts "src/app/(dashboard)/catalogs"
```
Expected: typecheck clean, lint clean (fix any new issues), targeted tests PASS. Fix to green before proceeding.

- [ ] **Step 3: Commit.**

```bash
git add "apps/web/src/app/(dashboard)/catalogs/AGENTS.md"
git commit -m "docs(catalogs): AGENTS.md for catalog workbench"
```

### Task 3.4: Manual smoke (optional, recommended)

- [ ] Use the `run` skill or `pnpm --filter @ga10/web dev`, open `/catalogs`, and verify: tree renders, select a catalog, add/edit item inline, reorder a row, run "fill missing languages" on a row, create a child catalog, delete an item. Capture a screenshot.

---

## Self-review notes (coverage)

- Spec §4 migration → Task 0.1. §5 server (tree/reorder/overlap) → 1.A; AI suggest/sort → 1.B; translate reuse → 0.3 client + 3.1 handlers. §6 UI components → 2.D/2.E/2.F + 3.1; pages/removals → 3.2; extras integration (import/export/clone/deps) → 3.1; view settings localStorage → 0.4 + 3.1; i18n → 1.C. §7 data flow → 3.1. §8 errors → dialogs (2.D/2.E) + service conflicts (existing). §9 tests → 1.A/2.D/2.E + 3.3.
- Contract names are consistent across tasks: `reorderCatalogTree`, `getCatalogOverlap`, `aiSuggestItems`, `aiSortItems`, `aiTranslateLabel` (client); `reorderCatalogTreeService`, `getCatalogOverlapService`, `catalogSuggestItems`, `catalogSortItems` (server).
