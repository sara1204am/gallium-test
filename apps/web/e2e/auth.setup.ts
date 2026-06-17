import { test as setup, expect } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const authFile = path.join(__dirname, '.auth/admin.json');

setup('admin login', async ({ page }) => {
  // This one-time fixture waits up to 60s for the cold-start /login hydration
  // gate plus up to 30s for the post-login redirect — well past the suite's
  // default 30s test timeout, which was killing the test before those waits
  // could complete. Give the whole fixture generous headroom.
  setup.setTimeout(240_000);
  await page.goto('/login');
  // Wait for the LoginForm itself to hydrate before submitting. The global
  // session hook also probes /api/auth/me, so that response is NOT a reliable
  // signal for *this* form's hydration. Instead, watch the submit button: the
  // LoginForm clears its one-shot "pulse" class ~1.7s after it mounts, which
  // only happens once its React onSubmit handler is attached. Without this gate
  // a fast click races ahead of hydration into a native GET form submit
  // (?email=…&password=… in the URL) that never logs in.
  const submit = page.getByRole('button', { name: 'Sign in', exact: true });
  // 60s (vs the suite default 8s): even with CI scoped to the chromium smoke
  // subset, the FIRST hit against a freshly-started `pnpm dev` server compiles
  // /login under turbopack cold-start, so the one-shot "pulse" class can linger
  // past the default expect timeout. This is the one-time setup fixture's
  // hydration gate, not a functional assertion — only this wait is loosened.
  await expect(submit).not.toHaveClass(/\bpulse\b/, { timeout: 60_000 });
  await page.getByLabel('Email', { exact: true }).fill(process.env.E2E_EMAIL ?? 'super_admin@example.com');
  // exact: true — the redesigned password field also exposes a "Show password"
  // toggle whose accessible name contains "Password".
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? 'sample');
  await submit.click();
  // Wait until we leave /login — may land on /welcome or / depending on seed
  // state. Generous timeout: a successful login shows the AuthSuccess screen for
  // ~3s before `router.push`, and against a freshly-started dev server the
  // destination route is compiled on first hit (turbopack cold-start can take
  // several seconds), which together overran the old 10s budget and flaked the
  // whole suite. 30s absorbs both; this is a one-time setup fixture.
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 90_000, waitUntil: 'commit' });
  await page.context().storageState({ path: authFile });
});
