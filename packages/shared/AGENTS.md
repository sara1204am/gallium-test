# AGENTS.md — packages/shared

Types and Zod schemas shared across `apps/web` and `apps/worker`.

## Layout

- `src/types/` — TypeScript types (Beneficiary, FormField, ws-events, jobs, ...).
- `src/schemas/` — Zod schemas mirroring the types.
- `src/index.ts` — barrel.

## Rules

- No runtime dependencies beyond `zod`.
- No imports from `apps/*` (that would create a cycle).
- Pure functions only; no side effects on import.
