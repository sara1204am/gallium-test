// End-to-end smoke against the running dev server. Hits the real HTTP
// surface (route handlers + middleware + Casbin), so it catches wiring bugs
// that the unit + service smokes miss.
//
// Prereq: `pnpm --filter @ga10/web dev` is running on :3000 and the DB has
// the seeded admin user. Run: `pnpm smoke:api` (from apps/web).
//
// Note on rate limits: login uses 2 attempts here (1 success + 1 failure)
// out of the 5/min/IP budget; /recovery/use uses 2 of 5/hour. To re-run
// several times in a row, flush Redis with
// `docker exec ga10-redis redis-cli FLUSHALL`. The ga10 redis listens on
// host port 6380 (the legacy stack may hold the default 6379).

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000';
const EMAIL = 'admin@ga10.local';
const PASSWORD = 'Admin123!Admin';

// ─── tiny cookie jar ─────────────────────────────────────────────────────────

const jar = new Map<string, string>();

function applySetCookie(res: Response): void {
  const headers = res.headers.getSetCookie?.() ?? [];
  for (const raw of headers) {
    const [pair] = raw.split(';');
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (value === '' || /expires=Thu, 01 Jan 1970/i.test(raw)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function cookieHeader(): string {
  return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

// ─── result tracking ─────────────────────────────────────────────────────────

let passCount = 0;
let failCount = 0;

function pass(label: string, detail?: string): void {
  console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ''}`);
  passCount++;
}

function fail(label: string, detail: string): void {
  console.error(`  ✗ ${label} — ${detail}`);
  failCount++;
}

function phase(name: string): void {
  console.log(`\n[${name}]`);
}

// ─── HTTP helpers ────────────────────────────────────────────────────────────

interface CallOpts {
  method?: 'GET' | 'POST';
  path: string;
  body?: unknown;
  csrf?: string | false; // false = omit header; string = override
  withCookies?: boolean;
}

async function call(opts: CallOpts): Promise<{ status: number; body: unknown; res: Response }> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.withCookies !== false && jar.size > 0) headers.cookie = cookieHeader();
  if (opts.csrf === undefined) {
    // default: read from jar if present
    const csrfFromJar = jar.get('zn45_csrf');
    if (csrfFromJar) headers['x-csrf-token'] = csrfFromJar;
  } else if (opts.csrf !== false) {
    headers['x-csrf-token'] = opts.csrf;
  }

  const res = await fetch(`${BASE}${opts.path}`, {
    method: opts.method ?? 'POST',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  applySetCookie(res);
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  return { status: res.status, body, res };
}

// ─── assertions ──────────────────────────────────────────────────────────────

function assertStatus(label: string, actual: number, expected: number, body?: unknown): boolean {
  if (actual === expected) {
    pass(label, `status ${actual}`);
    return true;
  }
  fail(label, `expected ${expected}, got ${actual} — body=${JSON.stringify(body)}`);
  return false;
}

function assertErrorCode(label: string, body: unknown, code: string): boolean {
  const b = body as { error?: { code?: string } } | null;
  if (b?.error?.code === code) {
    pass(label, `error.code='${code}'`);
    return true;
  }
  fail(label, `expected error.code='${code}', got body=${JSON.stringify(body)}`);
  return false;
}

// ─── phases ──────────────────────────────────────────────────────────────────

async function phase1_login() {
  phase('1. Login + cookies');
  const r = await call({
    path: '/api/auth/login',
    body: { email: EMAIL, password: PASSWORD },
  });
  if (!assertStatus('POST /api/auth/login', r.status, 200, r.body)) return false;
  const cookieNames = ['zn45_token', 'zn45_refresh', 'zn45_csrf'];
  for (const name of cookieNames) {
    if (jar.has(name)) pass(`Set-Cookie ${name}`);
    else fail(`Set-Cookie ${name}`, 'missing');
  }
  const user = (r.body as { user?: { roles?: string[]; email?: string } }).user;
  if (user?.email === EMAIL && user.roles?.includes('admin')) {
    pass('user.email + roles', `email=${user.email} roles=${user.roles?.join(',')}`);
  } else {
    fail('user.email + roles', `got ${JSON.stringify(user)}`);
  }
  return true;
}

async function phase2_me() {
  phase('2. GET /api/auth/me with cookies');
  const r = await call({ method: 'GET', path: '/api/auth/me' });
  if (!assertStatus('GET /api/auth/me', r.status, 200, r.body)) return false;
  const user = (r.body as { user?: { email?: string } }).user;
  if (user?.email === EMAIL) pass('user.email matches', user.email);
  else fail('user.email matches', `got ${JSON.stringify(user)}`);
  return true;
}

async function phase3_refresh() {
  phase('3. Refresh round-trip (with CSRF)');
  const oldAccess = jar.get('zn45_token');
  const r = await call({ path: '/api/auth/refresh' });
  if (!assertStatus('POST /api/auth/refresh', r.status, 200, r.body)) return false;
  const newAccess = jar.get('zn45_token');
  if (newAccess && newAccess !== oldAccess) pass('zn45_token rotated');
  else fail('zn45_token rotated', `old=${oldAccess ?? '<unset>'} new=${newAccess ?? '<unset>'}`);
  return true;
}

async function phase4_csrf_negative() {
  phase('4. CSRF guard');
  // Missing header
  let r = await call({ path: '/api/auth/refresh', csrf: false });
  assertStatus('refresh w/o x-csrf-token', r.status, 403, r.body);
  assertErrorCode('refresh w/o x-csrf-token', r.body, 'csrf_missing');
  // Wrong value
  r = await call({ path: '/api/auth/refresh', csrf: 'wrong-value' });
  assertStatus('refresh w/ wrong x-csrf-token', r.status, 403, r.body);
  assertErrorCode('refresh w/ wrong x-csrf-token', r.body, 'csrf_mismatch');
}

async function phase5_wrong_password() {
  phase('5. Login with wrong password');
  const r = await call({
    path: '/api/auth/login',
    body: { email: EMAIL, password: 'wrong-on-purpose' },
    withCookies: false, // avoid mixing in stale session
  });
  assertStatus('POST /api/auth/login (wrong pw)', r.status, 401, r.body);
  assertErrorCode('POST /api/auth/login (wrong pw)', r.body, 'invalid_credentials');
}

async function phase6_recovery_codes_generate(): Promise<string | null> {
  phase('6. Recovery codes — generate (authenticated)');
  const r = await call({ path: '/api/auth/passkey/recovery-codes/generate' });
  if (!assertStatus('POST recovery-codes/generate', r.status, 200, r.body)) return null;
  const codes = (r.body as { codes?: string[] }).codes;
  if (Array.isArray(codes) && codes.length === 8 && codes.every((c) => /^[A-Z0-9]{16}$/.test(c))) {
    pass('codes shape', `8 × 16-char base32`);
    // biome-ignore lint/style/noNonNullAssertion: codes.length === 8 checked above; index 0 is always defined
    return codes[0]!;
  }
  fail('codes shape', `got ${JSON.stringify(codes)}`);
  return null;
}

async function phase7_logout() {
  phase('7. Logout');
  const r = await call({ path: '/api/auth/logout' });
  assertStatus('POST /api/auth/logout', r.status, 200, r.body);
  // After logout, jar should be clean of session cookies (response sets
  // expired cookies and applySetCookie deletes them).
  const lingering = ['zn45_token', 'zn45_refresh', 'zn45_csrf'].filter((n) => jar.has(n));
  if (lingering.length === 0) pass('cookies cleared');
  else fail('cookies cleared', `still in jar: ${lingering.join(',')}`);
}

async function phase8_recovery_use(code: string) {
  phase('8. Recovery code use (anonymous; password required)');
  const r = await call({
    path: '/api/auth/passkey/recovery/use',
    body: { email: EMAIL, code, password: PASSWORD },
    withCookies: false,
  });
  if (!assertStatus('POST recovery/use', r.status, 200, r.body)) return;
  if (jar.has('zn45_token')) pass('new session issued');
  else fail('new session issued', 'no zn45_token cookie set');
}

async function phase9_recovery_use_replay(code: string) {
  phase('9. Recovery code is single-use');
  const r = await call({
    path: '/api/auth/passkey/recovery/use',
    body: { email: EMAIL, code, password: PASSWORD },
    withCookies: false,
  });
  assertStatus('POST recovery/use (replay)', r.status, 401, r.body);
  assertErrorCode('POST recovery/use (replay)', r.body, 'invalid_code');
}

// ─── Magic-link flow via mailpit ─────────────────────────────────────────────
// Phases 10–12 drive the full request-link → verify → complete chain. They
// hit mailpit's API to extract the recovery URL from the sent email. If
// mailpit isn't reachable, the phases are skipped with a soft warning.

const MAILPIT_API = process.env.SMOKE_MAILPIT_URL ?? 'http://localhost:8026';

async function mailpitAvailable(): Promise<boolean> {
  try {
    const r = await fetch(`${MAILPIT_API}/api/v1/info`);
    return r.ok;
  } catch {
    return false;
  }
}

async function clearMailpit(): Promise<void> {
  await fetch(`${MAILPIT_API}/api/v1/messages`, { method: 'DELETE' }).catch(() => undefined);
}

async function fetchLatestMagicLink(): Promise<string | null> {
  const list = await fetch(`${MAILPIT_API}/api/v1/messages?limit=1`).then((r) => r.json() as Promise<{
    messages?: { ID: string }[];
  }>);
  const msgId = list.messages?.[0]?.ID;
  if (!msgId) return null;
  const msg = await fetch(`${MAILPIT_API}/api/v1/message/${msgId}`).then((r) => r.json() as Promise<{
    Text?: string;
  }>);
  const m = msg.Text?.match(/http:\/\/[^\s]+\/auth\/recover\/([A-Za-z0-9._%-]+)/);
  return m?.[1] ?? null;
}

async function phase10_request_link() {
  phase('10. Recovery: request magic-link');
  await clearMailpit();
  const r = await call({
    path: '/api/auth/passkey/recovery/request-link',
    body: { email: EMAIL },
    withCookies: false,
  });
  if (!assertStatus('POST recovery/request-link', r.status, 200, r.body)) return false;
  const msg = (r.body as { ok?: boolean; message?: string }).message ?? '';
  if (msg.includes('registered')) pass('constant-shape response', msg);
  else fail('constant-shape response', `unexpected message: ${msg}`);
  return true;
}

async function phase11_verify_link(): Promise<string | null> {
  phase('11. Recovery: token verify');
  // Mailpit takes a moment to ingest the SMTP message.
  let token: string | null = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    token = await fetchLatestMagicLink();
    if (token) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!token) {
    fail('mailpit message received', 'no magic-link found within 2s');
    return null;
  }
  pass('mailpit message received', `token len=${token.length}`);

  const r = await call({
    method: 'GET',
    path: `/api/auth/passkey/recovery/verify/${encodeURIComponent(token)}`,
    withCookies: false,
  });
  if (!assertStatus('GET recovery/verify/[token]', r.status, 200, r.body)) return null;
  const body = r.body as { email?: string };
  if (body.email === EMAIL) pass('verify returned the seeded user', body.email);
  else fail('verify returned the seeded user', `got ${JSON.stringify(body)}`);
  return token;
}

async function phase12_complete(token: string) {
  phase('12. Recovery: complete with password');
  const r = await call({
    path: '/api/auth/passkey/recovery/complete',
    body: { token, password: PASSWORD },
    withCookies: false,
  });
  if (!assertStatus('POST recovery/complete', r.status, 200, r.body)) return;
  const body = r.body as { revokedPasskeyCount?: number; user?: { email?: string } };
  if (typeof body.revokedPasskeyCount === 'number') {
    pass('revokedPasskeyCount returned', `${body.revokedPasskeyCount} revoked`);
  } else {
    fail('revokedPasskeyCount returned', `got ${JSON.stringify(body)}`);
  }
  if (jar.has('zn45_token')) pass('new session issued');
  else fail('new session issued', 'no zn45_token after complete');
}

// ─── DMS read + reports (phases 13–15) ───────────────────────────────────────
// Run after phase 12, which leaves us authenticated (the complete handler
// issues a fresh session cookie). All three endpoints require auth + Casbin
// `dms:* read`.

async function phase13_dms_list() {
  phase('13. DMS: list documents');
  const r = await call({ method: 'GET', path: '/api/dms' });
  if (!assertStatus('GET /api/dms', r.status, 200, r.body)) return null;
  const body = r.body as { items?: Array<{ id: string; name: string }>; total?: number };
  if ((body.total ?? 0) >= 4 && body.items?.length) {
    pass('list returned seeded documents', `total=${body.total} items=${body.items.length}`);
    return body.items[0]?.id;
  }
  fail('list returned seeded documents', `got total=${body.total} items=${body.items?.length}`);
  return null;
}

async function phase14_dms_summary() {
  phase('14. DMS: summary aggregations');
  const r = await call({ method: 'GET', path: '/api/dms/summary' });
  if (!assertStatus('GET /api/dms/summary', r.status, 200, r.body)) return;
  const body = r.body as { total?: number; byCategory?: Array<{ category: string; count: number }> };
  if ((body.total ?? 0) >= 4) pass('summary.total', `${body.total} documents`);
  else fail('summary.total', `got ${body.total}`);
  if (Array.isArray(body.byCategory) && body.byCategory.length > 0) {
    pass('summary.byCategory', body.byCategory.map((c) => `${c.category}:${c.count}`).join(', '));
  } else {
    fail('summary.byCategory', `got ${JSON.stringify(body.byCategory)}`);
  }
}

async function phase15_dms_download(id: string) {
  phase('15. DMS: presigned download URL');
  const r = await call({ method: 'GET', path: `/api/dms/${encodeURIComponent(id)}/download` });
  if (!assertStatus(`GET /api/dms/${id}/download`, r.status, 200, r.body)) return;
  const body = r.body as { url?: string; expiresInSec?: number; fileName?: string };
  if (body.url?.startsWith('http://') && body.url.includes('X-Amz-Signature')) {
    pass('presigned URL shape', `${body.url.slice(0, 60)}…`);
  } else {
    fail('presigned URL shape', `got ${body.url}`);
  }
  if (body.expiresInSec === 300) pass('ttl matches service config', '300s');
  else fail('ttl matches service config', `got ${body.expiresInSec}`);
}

// ─── Forms (phases 16–19) ────────────────────────────────────────────────────

async function phase16_forms_list(): Promise<string | null> {
  phase('16. Forms: list active');
  const r = await call({ method: 'GET', path: '/api/forms' });
  if (!assertStatus('GET /api/forms', r.status, 200, r.body)) return null;
  const body = r.body as { items?: Array<{ id: string; slug: string; name: string }> };
  if (body.items && body.items.length >= 2) {
    pass('forms list returns seeded forms', body.items.map((f) => f.slug).join(', '));
    return body.items.find((f) => f.slug === 'contact-information')?.id ?? body.items[0]?.id ?? null;
  }
  fail('forms list returns seeded forms', `got ${JSON.stringify(body)}`);
  return null;
}

async function phase17_forms_get(formId: string) {
  phase('17. Forms: get detail');
  const r = await call({ method: 'GET', path: `/api/forms/${formId}` });
  if (!assertStatus('GET /api/forms/[id]', r.status, 200, r.body)) return;
  const body = r.body as { id: string; fields?: Array<{ name: string; type: string }> };
  if (Array.isArray(body.fields) && body.fields.length >= 3) {
    pass('detail.fields populated', body.fields.map((f) => `${f.name}:${f.type}`).join(', '));
  } else {
    fail('detail.fields populated', `got ${JSON.stringify(body.fields)}`);
  }
}

async function phase18_forms_submit(formId: string) {
  phase('18. Forms: submit response (valid)');
  const r = await call({
    path: `/api/forms/${formId}/responses`,
    body: {
      values: {
        full_name: 'Smoke Test',
        email: 'smoke@ga10.local',
        phone: '555-0000',
        notes: 'Submitted by smoke:api',
      },
    },
  });
  if (!assertStatus('POST /api/forms/[id]/responses', r.status, 200, r.body)) return;
  const body = r.body as { id?: string; submittedAt?: string };
  if (body.id && body.submittedAt) pass('response persisted', `id=${body.id.slice(0, 8)}…`);
  else fail('response persisted', `got ${JSON.stringify(body)}`);
}

async function phase19_forms_validation(formId: string) {
  phase('19. Forms: required-field validation');
  const r = await call({
    path: `/api/forms/${formId}/responses`,
    body: { values: { notes: 'missing required fields' } },
  });
  assertStatus('POST /api/forms/[id]/responses (missing required)', r.status, 400, r.body);
  assertErrorCode('POST /api/forms/[id]/responses (missing required)', r.body, 'invalid');
}

async function phase20_forms_responses(formId: string) {
  phase('20. Forms: admin sees responses');
  const r = await call({ method: 'GET', path: `/api/forms/${formId}/responses` });
  if (!assertStatus('GET /api/forms/[id]/responses', r.status, 200, r.body)) return;
  const body = r.body as { items?: Array<{ id: string; values: Record<string, unknown> }>; total?: number };
  if ((body.total ?? 0) >= 1) pass('responses include the submission', `total=${body.total}`);
  else fail('responses include the submission', `got total=${body.total}`);
}

// ─── DMS upload (phases 21–23) ───────────────────────────────────────────────
// Drives the full presigned-PUT flow: init → PUT to MinIO → confirm. Then
// re-lists to ensure the new document is visible.

const UPLOAD_BODY = 'Smoke upload via /api/dms — created by smoke:api.\n';

async function phase21_dms_upload_init(): Promise<{ id: string; uploadUrl: string; headers: Record<string, string> } | null> {
  phase('21. DMS upload: init');
  const r = await call({
    path: '/api/dms',
    body: {
      name: 'Smoke upload',
      fileName: 'smoke.txt',
      fileMime: 'text/plain',
      fileSize: Buffer.byteLength(UPLOAD_BODY, 'utf8'),
      categoryCt: 'smoke',
      description: 'Smoke-test upload — safe to delete.',
    },
  });
  if (!assertStatus('POST /api/dms', r.status, 200, r.body)) return null;
  const body = r.body as { id?: string; uploadUrl?: string; requiredHeaders?: Record<string, string>; expiresInSec?: number };
  if (body.id && body.uploadUrl?.startsWith('http://') && body.requiredHeaders?.['content-type']) {
    pass('init returns pending row + presigned PUT', `key…${body.uploadUrl.split('?')[0]?.slice(-32)}`);
    return { id: body.id, uploadUrl: body.uploadUrl, headers: body.requiredHeaders };
  }
  fail('init returns pending row + presigned PUT', `got ${JSON.stringify(body)}`);
  return null;
}

async function phase22_dms_put(uploadUrl: string, headers: Record<string, string>): Promise<boolean> {
  phase('22. DMS upload: PUT to MinIO');
  const res = await fetch(uploadUrl, { method: 'PUT', body: UPLOAD_BODY, headers });
  if (res.ok) {
    pass('MinIO accepted the PUT', `status ${res.status}`);
    return true;
  }
  fail('MinIO accepted the PUT', `status ${res.status} body=${await res.text().catch(() => '')}`);
  return false;
}

async function phase23_dms_confirm(id: string) {
  phase('23. DMS upload: confirm');
  const r = await call({ path: `/api/dms/${encodeURIComponent(id)}/confirm` });
  if (!assertStatus('POST /api/dms/[id]/confirm', r.status, 200, r.body)) return;
  const body = r.body as { status?: string };
  if (body.status === 'uploaded') pass('row flipped to uploaded');
  else fail('row flipped to uploaded', `got ${JSON.stringify(body)}`);

  // Sanity: the document should now appear in the list.
  const listed = await call({ method: 'GET', path: '/api/dms' });
  const items = (listed.body as { items?: Array<{ id: string }> }).items ?? [];
  if (items.some((i) => i.id === id)) pass('new document appears in /api/dms list');
  else fail('new document appears in /api/dms list', `id ${id} not present`);
}

// ─── AI auto-suggest (phase 24) ──────────────────────────────────────────────
// Hits the configured LLM provider for real. If the model errors (e.g. an
// AI_MODEL value the provider rejects), the route returns 502 ai_upstream
// and the phase emits a soft warning instead of failing the suite.

async function phase24_ai_suggest() {
  phase('24. AI: auto-suggest');
  const r = await call({
    path: '/api/ai/suggest',
    body: {
      fieldKey: 'notes',
      fieldLabel: 'Notes',
      fieldType: 'textarea',
      currentValue: '',
      context: { full_name: 'Smoke Test', purpose: 'platform demo' },
      language: 'en',
    },
  });
  if (r.status === 502) {
    const code = (r.body as { error?: { code?: string } } | null)?.error?.code;
    console.log(`  ⚠ POST /api/ai/suggest returned 502 (${code}) — upstream / model error.`);
    console.log(`    Check AI_MODEL in apps/web/.env.local. Not a smoke failure.`);
    return;
  }
  if (!assertStatus('POST /api/ai/suggest', r.status, 200, r.body)) return;
  const body = r.body as { suggestions?: Array<{ value: string; confidence: number }> };
  if (Array.isArray(body.suggestions) && body.suggestions.length > 0) {
    pass(
      'suggestions returned',
      `${body.suggestions.length} item(s); top="${body.suggestions[0]?.value.slice(0, 40)}…"`,
    );
  } else {
    fail('suggestions returned', `got ${JSON.stringify(body)}`);
  }
}

// ─── main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`Smoke target: ${BASE}`);

  // Probe the server is up — fail fast with a clear message.
  try {
    await fetch(`${BASE}/api/auth/login`, { method: 'OPTIONS' });
  } catch (e) {
    console.error(`\nCannot reach ${BASE}. Is the dev server running?`);
    console.error(`  pnpm --filter @ga10/web dev\n`);
    console.error(e);
    process.exit(2);
  }

  const ok1 = await phase1_login();
  if (!ok1) {
    summarize();
    process.exit(failCount > 0 ? 1 : 0);
  }
  await phase2_me();
  await phase3_refresh();
  await phase4_csrf_negative();
  await phase5_wrong_password();
  const firstCode = await phase6_recovery_codes_generate();
  await phase7_logout();
  if (firstCode) {
    await phase8_recovery_use(firstCode);
    await phase9_recovery_use_replay(firstCode);
  }

  if (await mailpitAvailable()) {
    if (await phase10_request_link()) {
      const token = await phase11_verify_link();
      if (token) await phase12_complete(token);
    }
  } else {
    phase('10–12. Magic-link flow (skipped — mailpit not reachable)');
    console.log(`  ⚠ ${MAILPIT_API} unreachable — start it with \`docker compose up -d mailpit\`.`);
  }

  // Phases 13–15 need an authenticated session. Phase 12 leaves cookies in
  // the jar (complete issues a fresh JWT); if 12 didn't run (mailpit
  // unavailable) we don't have a session for the DMS phases. The phase 8
  // session was also valid but logout (phase 7) cleared it. Skip with a
  // soft note in that case.
  if (jar.has('zn45_token')) {
    const sampleId = await phase13_dms_list();
    await phase14_dms_summary();
    if (sampleId) await phase15_dms_download(sampleId);

    const formId = await phase16_forms_list();
    if (formId) {
      await phase17_forms_get(formId);
      await phase18_forms_submit(formId);
      await phase19_forms_validation(formId);
      await phase20_forms_responses(formId);
    }

    const upload = await phase21_dms_upload_init();
    if (upload) {
      const ok = await phase22_dms_put(upload.uploadUrl, upload.headers);
      if (ok) await phase23_dms_confirm(upload.id);
    }

    await phase24_ai_suggest();
  } else {
    phase('13–24. DMS + Forms + AI (skipped — no active session)');
    console.log('  ⚠ Need the magic-link complete in phase 12 to issue a session.');
  }

  summarize();
  process.exit(failCount > 0 ? 1 : 0);
}

function summarize() {
  const total = passCount + failCount;
  console.log(`\n──────────────────────────────`);
  if (failCount === 0) {
    console.log(`OK — ${passCount}/${total} checks passed.`);
  } else {
    console.log(`FAIL — ${passCount}/${total} passed, ${failCount} failed.`);
  }
}

main().catch((e) => {
  console.error('smoke crashed:', e);
  process.exit(1);
});
