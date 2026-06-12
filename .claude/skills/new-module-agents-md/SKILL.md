---
description: Create the per-module AGENTS.md when a new module directory is added. Use right after the `new-module` skill scaffolds the directory.
---

# New module AGENTS.md

Per the AI-friendly docs system (one `AGENTS.md` per important directory, as stated in the root `AGENTS.md`), every important directory has its own `AGENTS.md`. This skill creates the one for a new feature module.

## Inputs

- Entity name in PascalCase (e.g. `Beneficiary`).
- Plural lowercase (e.g. `beneficiaries`).
- Tier (1 / 2 / 3).
- Roles with default access (comma-separated, e.g. `admin, editor, viewer`).

## Steps

1. Copy `_templates/module-AGENTS.md.template` to
   `apps/web/src/app/(dashboard)/<plural>/AGENTS.md`.
2. Replace placeholders:
   - `{{Name}}` → PascalCase.
   - `{{name}}` → camelCase.
   - `{{plural}}` → plural lowercase.
   - `{{Tier}}` → tier number.
   - `{{Roles}}` → role list.
3. Customise the "Scope" section with a real one-line description of the entity.
4. If the module's routes / files / pages diverge from the standard pattern, edit those sections instead of leaving the template defaults.
5. Update the parent `apps/web/src/app/(dashboard)/AGENTS.md` (if it exists) to include this module in its index.
6. Update `DOCS_INDEX.md` only if the module ships unique docs of its own.
7. Run `pnpm orchestration:generate` so the new module is registered in `orchestration-config.md`. If the auto-inferred tier is wrong, add an `orchestration:` YAML frontmatter block at the top of this AGENTS.md (see the template comment) and re-run.

## Validation

- File exists at the target path.
- All `{{placeholders}}` replaced (no `{{` left).
- Linked rules and skills referenced by `.md` file path exist.
- `pnpm typecheck` still passes (no broken imports introduced by changes elsewhere).
- `pnpm orchestration:check` exits 0.

## Rules to read

- `react-patterns.md`
- `server-layer.md`
- `i18n.md`

## Example output snippet

```markdown
# AGENTS.md — Beneficiary module

**Tier:** 2.
**Casbin resource:** `beneficiary:*`.
**Default roles with access:** admin, editor, viewer.

## Scope

A Beneficiary is the primary subject of case-management workflows — the renamed entity that was "Student" in the legacy system. Office-scoped via `MULTITENANCY.md`.
...
```
