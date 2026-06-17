# AGENTS.md — apps/web/src/server/db

**SERVER-ONLY** — never imported from a `'use client'` file.

## Purpose

Small DB-access helpers that sit alongside the parent-level `prisma.ts`
(Prisma client singleton) and `redis.ts`. This directory holds read-routing
only; the actual clients are created in `../prisma.ts` / `../redis.ts`.

## Key files

- `read-client.ts` — `readPrisma(ctx)` returns `ctx.prismaReplica` when a read
  replica is configured (`DATABASE_URL_REPLICA`), otherwise falls back to
  `ctx.prisma` (the primary singleton from `../prisma.ts`).

## What it talks to

- `RequestContext` from `../http/context` (reads `prisma` / `prismaReplica`).
- Heavy-read paths (stats aggregations, semantic search, AI spend roll-up,
  library RAG) pass `readPrisma(ctx)` to Prisma `$queryRaw`.

## Critical files

- `read-client.ts` — reads ONLY. Never route writes (`$execute*`) through it;
  a replica is read-only and Postgres will reject the write.
