@AGENTS.md

This file is read by Claude Code. The root `AGENTS.md` is the source of truth; this file points to it.

## Claude-specific notes

- The code is the single source of truth. When in doubt, verify against the code.
- Always read `AGENTS.md` first, then the relevant subdirectory `AGENTS.md`, then matching `.claude/skills/<task>/SKILL.md`.
- Apply rules from `.claude/rules/*.md` whose `paths:` glob matches the file you are editing.
- Use `_templates/` skeletons for new files; replace `{{placeholders}}`.
- When you change a directory's structure, update the local `AGENTS.md` in the same change.
- Never add `any` types. If absolutely necessary, comment with `// AI: any allowed because <reason>`.
- All user-visible strings go through `useTranslations()` (next-intl). No hardcoded text in components.
- Server-only code lives in `src/server/*` and must import nothing from `src/lib/*` (client) or vice versa.

## Tools allowed

- Bash for `pnpm`, `prisma`, `docker compose`.
- Read/Edit/Write within the workspace.
- Web search for library docs.
