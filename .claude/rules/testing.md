---
paths:
  - "apps/web/**/*.test.ts"
  - "apps/web/**/*.test.tsx"
  - "apps/web/**/*.spec.ts"
  - "apps/web/e2e/**/*.ts"
  - "apps/worker/**/*.test.ts"
  - "packages/shared/**/*.test.ts"
---

# Testing Rules

## Unit (Vitest)

- File: `<source>.test.ts(x)` next to the source.
- Fast: no DB, no network. Mock at the boundary.
- Pure functions and reducers must have ≥90% coverage.

## Component (React Testing Library)

- Render via `render()` from `@testing-library/react`.
- Query by role, label, text — never by `data-testid` unless no alternative.
- Use `userEvent` not `fireEvent` for interactions.
- For server components, render via the Next.js test harness (Phase 4 if needed).

## Integration (Vitest + Test DB)

- Use a separate `DATABASE_URL_TEST` Postgres in `docker-compose.test.yml`.
- Wrap each test in a transaction that rolls back (e.g. `vitest-prisma`).
- Test the full Service → Repository chain.

## E2E (Playwright)

- Files in `apps/web/e2e/`.
- Use the auth fixture (`apps/web/e2e/portal/fixtures.ts`) to log in once per spec file. (There is no generic top-level `e2e/fixtures.ts`; the portal fixture is the established pattern — clone it for new suites.)
- Run against a fresh Docker stack (`docker compose up && pnpm db:seed`).
- Tag flaky tests with `@flaky` and skip in CI until fixed.

## Critical Paths (must have E2E)

- Login (online + offline)
- Signup (with AI assistant)
- Beneficiary CRUD
- DMS upload + download
- Sync round-trip (offline writes → reconnect → server sees them)
- Catalog cascading (country → state → city → district)
- AI auto-suggest in a form

## Coverage Targets

- Unit: ≥80% line coverage on `src/lib/**` and `src/server/services/**`.
- E2E: critical paths above. No coverage % target.

## Performance Tests

- k6 scripts in `apps/web/perf/`.
- Run pre-cutover and after major releases.
