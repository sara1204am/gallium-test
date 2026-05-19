---
description: Create a new AGENTS.md file for a directory that lacks one.
---

# New AGENTS.md

## When

When you create a new directory containing nontrivial code (a new feature, layer, or module), add an `AGENTS.md`.

## Template

```markdown
# AGENTS.md — <directory purpose>

## Purpose

<1-2 sentences>

## What lives here

- `<file>` — <description>

## Conventions

- <conventions specific to this directory>

## Related rules

- `.claude/rules/<relevant>.md`

## Related skills

- `.claude/skills/<relevant>/SKILL.md`

## Don't

- <anti-patterns>
```

## Steps

1. Identify the directory's purpose.
2. List its files briefly.
3. List rules/skills that apply.
4. Cross-link to parent `AGENTS.md`.
5. Save.

## Validation

- `find . -name AGENTS.md` shows the new file.
- Parent `AGENTS.md` mentions or links to it.
