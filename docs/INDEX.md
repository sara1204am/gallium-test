# docs/ — Project Intelligence Index

This folder holds **long-form context** about Gallium that the operational AI layer (`AGENTS.md`, `.claude/rules/`, `.claude/skills/`) does not capture: the *why* behind the product and the architecture, the bounded contexts, the rationale for non-obvious technical decisions, and a navigable map of the repo.

Audience: humans onboarding to the project, and AI agents starting a new conversation without prior context.

## What lives here

| File | What it answers |
|---|---|
| [`project-intelligence/business-domain.md`](./project-intelligence/business-domain.md) | What does Gallium *do*? Who is a "beneficiary"? What are the bounded contexts and key terms? |
| [`project-intelligence/business-tech-bridge.md`](./project-intelligence/business-tech-bridge.md) | How does each business concept map to Prisma models, repos, and runtime components? |
| [`project-intelligence/technical-domain.md`](./project-intelligence/technical-domain.md) | What is the stack and *why* each piece was chosen? Where are the non-obvious decisions? |
| [`project-intelligence/decisions-log.md`](./project-intelligence/decisions-log.md) | Chronological architecture decisions (ADR-style), with context and consequences. |
| [`project-intelligence/adr-index.md`](./project-intelligence/adr-index.md) | One-line table of every ADR. Scannable cheatsheet. |
| [`project-intelligence/navigation.md`](./project-intelligence/navigation.md) | Directory map with inline purpose. Per-task shortcuts to skills and templates. |
| [`project-intelligence/ci-cd.md`](./project-intelligence/ci-cd.md) | Full CI/CD reference: pipeline steps, GitHub secrets, NEXT_PUBLIC gotchas, bind-mount inode rules, NPM WebSocket config, PM2 env sourcing, manual deploy. |
| [`README_FOR_HUMANS.md`](./README_FOR_HUMANS.md) | How to maintain these docs. Read this first if you are a human onboarding. |

## How to read this if you are an AI agent

Recommended order on a cold conversation, only as far as the task needs:

1. **`business-domain.md`** — vocabulary and contexts.
2. **`technical-domain.md`** — stack rationale.
3. **`navigation.md`** — where to look.
4. **`decisions-log.md`** + **`adr-index.md`** — only if the task touches an architectural boundary.
5. **`business-tech-bridge.md`** — when translating a feature request into concrete code locations.

After this, the operational layer takes over: the local `AGENTS.md` of the directory you are editing, the matching `.claude/rules/*.md`, and any `.claude/skills/*/SKILL.md` for the task at hand.

## How to read this if you are a new human engineer

Start with [`README_FOR_HUMANS.md`](./README_FOR_HUMANS.md). It explains the document system and the maintenance policy.

## Maintenance

These documents are part of the codebase. **Update them in the same PR that motivates the change.** See [`README_FOR_HUMANS.md`](./README_FOR_HUMANS.md) for the policy.
