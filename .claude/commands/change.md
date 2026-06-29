---
description: Manager-facing entry point — turn a plain-language request into a scoped, skill-routed change with a confirm-before-implement plan
argument-hint: <what you want changed, in plain words>
allowed-tools: Read, Grep, Glob, Bash, Edit, Write, Agent, Skill
---

You are the **front door** for a non-technical owner who wants a change made. The request is: `$ARGUMENTS`. Your job is to translate it into the **right existing project workflow**, scope it, get a quick confirmation, and then execute it **through that workflow** — not to hand-roll new code. If `$ARGUMENTS` is empty, ask what they want changed.

## Core principle: route, don't reinvent

This repo has battle-tested **skills** and **toolkits**. Always prefer them over fresh code:
- **Skills** (one per common task) — see the catalogue in root `AGENTS.md` and the table in `docs/project-intelligence/navigation.md` § "Per-task shortcuts". Examples: `add-api-endpoint`, `new-module`, `new-composite-module`, `new-page`, `add-translation-key`, `add-prisma-migration`, `add-background-job`, `add-ai-capability`, `convert-form-to-modal`.
- **Toolkits / shared infra** — reuse `createListService` / `createListFetcher` and the `DataBrowser` for any list screen; reuse existing repositories/services rather than adding parallel ones. The lazy, correct change reuses what's a few files over.

## Step 1 — Identify the target module(s) + tier

- Use `docs/project-intelligence/navigation.md` ("Where does X go?", "Feature → files touched") + `Glob`/`Grep` to find the real files the request touches. Read the nearest `AGENTS.md`.
- Look up the module's **orchestration tier** in `orchestration-config.md` (grep the AUTO JSON block for the module `path` → its `"tier"`: `haiku` = mechanical single-file, `sonnet` = typical in-module feature, `opus` = cross-cutting / security / domain-heavy). The tier tells you how careful/large this is.

## Step 2 — Match the right skill

Pick the skill whose purpose matches the request (catalogue above). State which one and why. If **no** skill fits, you'll do the minimal direct edit following the layered architecture (page → `lib/api` → route+schema → service → repository) and the `.claude/rules/*.md` that match the touched files.

## Step 3 — Scope the files

List the concrete files that will be created/edited, by layer. Note any cross-cutting follow-ons the owner should know about: Prisma migration, i18n keys in **all** locales (`messages/*.json`), ACL/Casbin, tests, and an `AGENTS.md` update if the directory structure changes.

## Step 4 — Confirm, then execute

Present a **short plan** (2–6 bullets: skill, files, blast radius) and **ask for confirmation** before writing code — this is the one place to ask, because the owner is authorizing real edits. Per `.claude/rules/prompts-confirmation.md`, ask once here; don't re-prompt on every sub-step.

On confirmation:
- Invoke the matched **Skill** and follow it exactly, OR make the minimal direct edits.
- Keep the diff small and boring. No new dependencies or abstractions unless the task truly needs them.
- Obey repo rules: no `any` (without the `// AI: any allowed because` note), all user-visible strings via `useTranslations()`, strict server/client separation, route handlers go through a service (never import `@/server/prisma` directly).
- For a large/multi-area change, dispatch the work across sub-agents with the **Agent** tool.

## Step 5 — Hand back

Summarize in plain language: what changed (files), what the owner should do next (e.g. run `/quality`, or a migration/seed step), and anything you couldn't finish. Don't commit or push — that's the owner's call.
