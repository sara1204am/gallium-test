# Portal E2E Tests

Playwright tests for the Beneficiary Portal v2. Visual-regression baselines and
functional flows per the Spec & Visual Contract (§4–§5).

---

## 1. Running the tests

```bash
# All portal tests (functional + visual):
pnpm --filter @ga10/web test:e2e -- portal/

# A single file:
pnpm --filter @ga10/web test:e2e -- portal/auth.spec.ts

# Run against a custom URL:
E2E_BASE_URL=http://localhost:3001 pnpm --filter @ga10/web test:e2e -- portal/

# With the HTML reporter (opens in browser after run):
pnpm --filter @ga10/web test:e2e -- portal/ --reporter=html
```

> Prerequisites: `docker compose up` + `pnpm db:seed` to bring up Postgres and
> seed the test beneficiary (`PORTAL_E2E_USER` / `PORTAL_E2E_PASS` env vars).

---

## 2. Updating visual-regression snapshots

Whenever a legitimate visual change is made (new feature, intentional redesign),
regenerate the affected baseline(s):

```bash
# Regenerate all portal snapshots:
pnpm --filter @ga10/web test:e2e -- portal/visual.spec.ts --update-snapshots

# Regenerate a specific screen only:
pnpm --filter @ga10/web test:e2e -- portal/visual.spec.ts --update-snapshots \
  --grep "visual: login-desktop-light"
```

Commit the new/updated PNGs in a dedicated commit with message format:
```
test(portal): update visual baseline for <screen> — <reason>
```

---

## 3. Capturing prototype baselines

The spec (§4.6) defines the baseline workflow starting from the HTML prototype.
To generate reference screenshots:

1. Open `tmp/beneficiary_portal/beneficiary_portal/Beneficiary Portal.html` in
   Chromium (right-click → Open With → Chrome/Chromium).

2. Open the **Tweaks panel** (bottom-right of the prototype) and set:
   - Density: **Compact**
   - Corners: **Rounded**
   - Primary colour: **`#2563eb`** (the shipped default)

3. Use the **"Jump to"** and **State switcher** controls to navigate to each
   screen and state listed in the §4.4 matrix.

4. For each state, take a screenshot at each viewport:
   - Mobile: set browser window to 375 × 812 (DevTools Device → iPhone SE)
   - Tablet: 768 × 1024 (iPad Mini)
   - Desktop: 1280 × 900

5. Save screenshots to `apps/web/e2e/snapshots/portal/` following the naming
   pattern used in `visual.spec.ts`:
   ```
   <screen>-<viewport>-<mode>.png
   ```
   e.g. `login-desktop-light.png`, `dashboard-mobile-dark.png`.

6. Commit the baseline PNGs as a single `test(portal): add visual baselines` commit.

---

## 4. Auth fixture setup

Tests that require an authenticated session use `PORTAL_E2E_USER` and
`PORTAL_E2E_PASS` environment variables. Default values (for local dev):

```
PORTAL_E2E_USER=testbeneficiary@ga10.local
PORTAL_E2E_PASS=BeneficiaryTest123!
```

Add a seeded beneficiary with these credentials to `prisma/seed.ts` (or your
local seed script). Tests marked `test.fixme()` will be skipped until:
1. The credentials exist in the DB.
2. The `fixme` call is removed from the test.

---

## 5. Diff classification per §4.7

When a snapshot diff fails in CI, download the `-actual` and `-diff` artifacts
from the Playwright HTML report and classify the diff:

| Class | Criterion | Action |
|---|---|---|
| **CRITICAL** | Misalignment > 2 px, wrong colour, missing/extra element, broken responsive layout | **Blocks merge.** Fix the regression and re-run. |
| **MINOR** | ≤ 2 px shift, antialiasing, cross-browser subpixel rendering | Add a written justification in the PR description and get approval before merging. |
| **INTENTIONAL** | Deviation required by spec (e.g. touch target raised to 44 px on mobile per WCAG 2.5.5) | Document in the PR with a link to the requirement; update the baseline. |

Regenerate baselines for MINOR/INTENTIONAL diffs using `--update-snapshots`
(see §2 above).

---

## 6. File index

| File | Purpose |
|---|---|
| `fixtures.ts` | `portalTest` (authenticated) + `unauthPortalPage` fixtures |
| `auth.spec.ts` | Login, signup, forgot-password, locked account, signup-invited |
| `onboarding.spec.ts` | 3-step wizard flow, back button, skip |
| `navigation.spec.ts` | Nav links, active indicator, hamburger drawer, user menu |
| `documents.spec.ts` | List, upload modal, grid/list toggle, delete drawer |
| `forms.spec.ts` | Pending/submitted tabs, FormFillModal, submit confirmation |
| `help.spec.ts` | FAQ accordion, new-ticket modal, ticket drawer reply |
| `assistant.spec.ts` | FAB, panel open/close, chips, send, loading, rate limit |
| `visual.spec.ts` | Visual-regression matrix: all routes × 3 viewports × 2 themes |
