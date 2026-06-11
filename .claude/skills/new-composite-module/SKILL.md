---
name: new-composite-module
description: Scaffold a whole feature module with a PARENT entity plus a 1-N CHILD entity end-to-end (DB → API → pages → nav → i18n → ACL), cloning the rich `beneficiaries` module. Use when the user asks to "generate a section like beneficiaries", or a module where one entity HAS MANY of another — e.g. "students that have family members", "projects with milestones", "clients with contacts".
---

# New Composite Module (parent + 1-N child)

`new-module` only scaffolds a single flat entity. This skill clones the full
**beneficiaries** module (list + 7-tab detail + notes/WS + forms + alerts +
history + soft-delete + modals + offline + portal auth) for a new **parent**
entity, and generates a real **child** entity (its own fields, nested CRUD API,
and a detail tab) related 1-N to the parent.

The mechanical clone is done by a generator; the cross-cutting wiring that is not
safe find/replace (Prisma models, nav, i18n, Casbin) you do as guided steps.

> **v1 scope:** one parent + one 1-N child, one level deep. N-N and grandchildren
> are follow-ups (do them by hand after, following the same child pattern).

## Step 0 — Guided intake (confirm each block before generating)

Create a TodoWrite list and gather, asking the user only for what's missing:

1. **Parent entity** — PascalCase singular (`Student`), camelCase (`student`),
   plural (`students`).
2. **Parent fields** — beyond the inherited beneficiary columns, the entity-specific
   ones (name/type). The clone already brings the full beneficiary field set; note
   which to keep vs. prune later.
3. **Child entity** — the child is fully generic (a contact, milestone, line item,
   address, … — *not* tied to "family"). Gather: PascalCase (`FamilyMember`),
   camelCase (`familyMember`), camelCase plural (`familyMembers`), Prisma model id
   snake_case (`student_family_member`), URL segment (`family-members`), route
   param (`familyMemberId`), i18n namespace (`students.familyMembers`), and an
   optional PrimeIcons `icon` for the tab (default `pi pi-bookmark`).
4. **Child fields** — list of `{ name, column, type, zod, required?, primary?, secondary? }`.
   `type` ∈ `string|number|float|boolean|Date|json`. `primary`/`secondary` choose
   the row title/subtitle in the child tab.
5. **Roles (Casbin)** — which roles get CRUD on `<parent>:*` and `<child>:*`
   (default mirrors beneficiaries: `admin, editor, viewer`).

Write the answers to a spec file (e.g. `/tmp/<parent>.json`) in the shape
documented in `scripts/scaffold/README.md`.

## Step 1 — Mechanical clone (generator)

```bash
pnpm scaffold:composite --spec /tmp/<parent>.json --dry-run   # review the file plan
pnpm scaffold:composite --spec /tmp/<parent>.json             # write
```

This clones the beneficiaries file tree (app routes, `@modal`, api, server
repos/services/schemas, queue, components, lib/api) renaming `beneficiary`→
`<parent>`, and generates the child files (schema, repository, service, nested
routes, `<Child>sTab.tsx`) from `_templates/child-*`. It does **not** touch
`schema.prisma`, nav, i18n, or seeds — those are Steps 2–6.

Read `reference/beneficiaries-map.md` for the full source→target manifest.

## Step 2 — Prisma models + migration  (skill: `add-prisma-migration`)

1. In `apps/web/prisma/schema.prisma`, copy the `beneficiary` model block, rename
   it to `<parent>` (and its `beneficiary_note` / `beneficiary_form_assignment`
   relations to `<parent>_note` / `<parent>_form_assignment`). Add the relation
   array for the child: `<children>  <child_model>[]`.
2. Add the child model using `_templates/child-model.prisma.template` (fill the
   `{{...}}` tokens + `{{CHILD_FIELDS}}` from the spec). Add the back-relation on
   `user` if needed (the child has an `author` relation like `beneficiary_note`).
3. `pnpm db:migrate` (name it `add_<parent>_module`). Review the SQL.
4. Register the child in `AUDITED_MODELS` if you want it in the history timeline.

## Step 3 — Register the child tab in the detail page

In `apps/web/src/app/(dashboard)/<plural>/[id]/page.tsx`, add the child tab to the
tab array and render `<{{Child}}sTab {{parent}}Id={id} />` (import from
`./tabs/{{Child}}sTab`). Decide where it sits among the inherited tabs (Summary,
Notes, Forms, Documents, Alerts, Reports, History) and prune any inherited tab the
entity doesn't need.

## Step 4 — Navigation (3 files)

Add the module to all three:
- `apps/web/src/components/AppShell/index.tsx` — `NAV` array entry.
- `apps/web/src/components/CommandPalette/navigation-items.ts`.
- `apps/web/src/server/ai/tools/navigation.tools.ts`.

## Step 5 — i18n  (skill: `add-translation-key`)

Add the `<plural>.*` namespace to `apps/web/messages/en.json` (clone the
`beneficiaries` block and rename), plus the child tab namespace `<i18n>` with at
least: `title, desc, add, addTitle, editTitle, save, saved, saveFailed, cancel,
edit, delete, deleteTitle, deleteBody, deleted, actionFailed, loading, emptyTitle,
emptyBody` and a `field_<name>` per child field. Then `pnpm i18n:sync`.

## Step 6 — Casbin policies (seed)

Seed `<parent>:*` and `<child>:*` policies for the chosen roles in the casbin seed
(mirror how `beneficiary:*` is seeded). The child service reuses the parent's
`<parent>:*` resource, so child policies are optional unless you want finer grain.

## Step 7 — Docs + orchestration

- The generator already cloned the module `AGENTS.md`; update its Scope/relations
  to describe the parent + child (or re-run `new-module-agents-md`).
- Update the parent `apps/web/src/app/(dashboard)/AGENTS.md` index.
- `pnpm orchestration:generate`.

## Rules

`prisma.md`, `server-layer.md`, `data-layer.md`, `auth-acl.md`, `security.md`,
`i18n.md`, `react-patterns.md`, `testing.md`.

## Validation

- `pnpm -w typecheck && pnpm -w lint` pass (no `any`; all strings via `useTranslations`).
- `pnpm db:migrate` applies `<parent>` + `<child_model>` tables; `pnpm db:seed` is green.
- App up: `/<plural>` lists; create via `@modal`; `/<plural>/[id]` shows the child
  tab; add/edit/delete a child persists and (if audited) shows in History.
- API smoke: `GET/POST /api/<plural>` and `GET/POST /api/<plural>/[id]/<kebab>`
  (200/201; cross-tenant id → 404).
- `new-module` and `beneficiaries` are unchanged (no stray diffs).
