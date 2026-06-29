# Gallium

Offline-first, AI-first Next.js PWA for organizations that serve **beneficiaries** — structured intake via forms, document management (DMS), and decision support via reports and semantic search. Multi-tenant at the office level with Casbin-driven ACL.

## For AI agents

Start at [`AGENTS.md`](./AGENTS.md), then the project-intelligence layer in [`docs/INDEX.md`](./docs/INDEX.md). Per-directory `AGENTS.md` files and `.claude/rules/*.md` (auto-applied by path glob) carry the local conventions.

## For humans

See [`docs/README_FOR_HUMANS.md`](./docs/README_FOR_HUMANS.md) for setup, architecture, and day-to-day workflow.

## Key commands

```bash
pnpm setup     # bootstrap: env, docker stack (postgres/redis/minio), migrate + seed
pnpm dev       # run apps/web + apps/worker in parallel
pnpm quality   # typecheck + lint + test:coverage + knip + audit (the CI gate)
```

## Monorepo layout

- `apps/web` — Next.js app (SSR + Route Handlers + Prisma + AI).
- `apps/worker` — Node worker (WebSocket gateway, BullMQ jobs, scheduler).
- `packages/*` — cross-app code: `shared` (types + Zod schemas), `mcp`, `mcp-runtime`.
