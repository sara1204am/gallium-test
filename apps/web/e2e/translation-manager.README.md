# Translation Manager — e2e setup

`translation-manager.spec.ts` covers the editor's critical path against a real
running app. As of Phase 6 the spec is **enabled** (no top-level `.skip()`);
individual scenarios self-skip when their environment prerequisites aren't met.

## What the spec assumes

1. A running Next.js dev server on `http://localhost:3000` (the Playwright
   `webServer` config in `apps/web/playwright.config.ts` boots `pnpm dev`).
2. Postgres + Redis up (`docker compose up -d`).
3. The DB seed has produced an admin user — defaults `admin@ga10.local` /
   `Admin123!Admin`. Override via `E2E_EMAIL` / `E2E_PASSWORD`.
4. The Translation Manager bootstrap has completed at least once on the
   running DB. Trigger it by visiting `/admin/translations` manually with the
   admin user, or run:
   ```
   pnpm --filter @ga10/web exec tsx -e \
     'import { bootstrapTranslations } from "./src/server/services/translations/bootstrap.service"; await bootstrapTranslations({ force: false });'
   ```

## Per-scenario prerequisites

| Scenario | Needs DB? | Needs worker? | Needs Anthropic API key? |
|---|---|---|---|
| dashboard renders | yes | no | no |
| create + edit a key | yes (writable) | no | no |
| publish a version | yes | **yes** | no |
| restore a version | yes | no | no |
| delete + undo | yes | no | no |
| delete + commit | yes | no | no |
| import via wizard | yes | no | no |
| export ZIP | yes | no | no |
| Cmd+K quick search | yes | no | no |

The **worker-only** scenario gates on `E2E_WORKER_RUNNING=1`. CI must set this
env var when it starts both processes:

```
pnpm --filter @ga10/worker dev &
E2E_WORKER_RUNNING=1 pnpm --filter @ga10/web exec playwright test translation-manager
```

## Local one-shot run

```
docker compose up -d
pnpm --filter @ga10/web db:seed     # ensure admin user + bootstrap
pnpm --filter @ga10/worker dev &
E2E_WORKER_RUNNING=1 pnpm --filter @ga10/web exec playwright test translation-manager
```

## Known gaps

- The spec does not seed a dedicated translation fixture. It assumes the
  default messages bundle (`en.json`, `es.json`, `fr.json`) has been
  bootstrapped — every scenario tolerates `auth.*` and `common.*` keys
  existing because they're seeded by the app's own message files.
- No AI scenarios yet. When AI-generate / AI-validate scenarios are added,
  they should gate on `process.env.ANTHROPIC_API_KEY` being set.
- The `publish a version` scenario waits 10 s for the worker; this is the
  current sync ceiling. If your local worker is slow, bump the timeout.
