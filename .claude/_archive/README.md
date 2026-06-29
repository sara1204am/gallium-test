# Archived skills

These are completed **one-shot epic phase-runner** skills for two epics that are
already built:

- `rpt-0-cleanup` … `rpt-7-integration` — the **reports** epic.
- `wiz-0-shell` … `wiz-6-finish` — the **report-wizard** epic.

Each one was a single-use scaffolder that ran a numbered phase from
`.claude/reports-epic/` / `.claude/report-wizard-epic/`. Now that both epics
ship, these only clutter the per-session skill list (the `wiz-*` ones even
carry empty `description:` frontmatter).

They live here, **outside `.claude/skills/`**, so they don't load into agent
context — but are kept for reference. If an epic phase ever needs to be re-run,
move the relevant dir back under `.claude/skills/`.
