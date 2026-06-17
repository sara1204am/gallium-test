# Plan — Shared critical-action confirmation modal (`ConfirmActionDialog`)

> Status: **executed on `feat/shared-confirmation-modal`** (2026-06-16). All 5 fronts +
> the consequences alert (ADD-08) implemented; `pnpm typecheck` clean, Biome clean,
> 28 unit/route tests green. PENDING: Playwright E2E + manual exercise against a live
> stack, then a single PR to `master`.
> Date: 2026-06-16.

## Context

The system needs a **shared, generic modal** to confirm **any critical/destructive system action** — deletions, irreversible state changes, sensitive administrative operations, etc. — in any module (beneficiaries, forms, documents, reports, settings…). The centerpiece of this plan is **that reusable component**, domain-agnostic: it receives the action and the texts via props and knows nothing about the entity being confirmed.

`DeleteConfirmDialog` + `useConfirmDelete` already exist (a simple PrimeReact `ConfirmDialog` wrapper). There is **also** a second, distinct confirmation primitive — `ConfirmDialog` inside `components/DataBrowser/` — which is what powers the **bulk** `BulkAction.confirm` path (NOT `DeleteConfirmDialog`; verified 2026-06-16). Neither covers what a sensitive-action confirmation requires: explicit state machine, step-up re-authentication, offline confirmation by typing the name, full accessibility, or double-submit protection. That is why `ConfirmActionDialog` is a **new, separate component** that satisfies REQ-01…11 and ADD-01/02/03/05/07.
> **Three confirmation patterns will coexist after this PR** — (1) `DeleteConfirmDialog`/`useConfirmDelete`, (2) DataBrowser's internal `ConfirmDialog` (bulk), (3) the new `ConfirmActionDialog`. This PR **does not touch (1) or (2)**; consolidation is explicitly out of scope. Note this in the component's `AGENTS.md` so future work knows which to reach for.

**The per-row beneficiary delete is only the first example consumer**, not the goal. It serves to (a) demonstrate the component contract with a real case and (b) close a current gap: today that delete runs **without confirmation** (`beneficiary-list-client.tsx:79`, `await deleteBeneficiary(row.id)`); only the **bulk** delete has a basic confirmation via `BulkAction.confirm`. The initial wiring (REQ-10) integrates the modal **only** there; the remaining modules adopt it later by mounting the same component with their own props.

### Key finding — 2FA/TOTP (verified in code, 2026-06-16)
**There is NO 2FA/TOTP in the current system.** Verified:
- `apps/web/prisma/schema.prisma:6` — "MFA fields dropped (no TOTP — 2026-05-09 lock)": there are no MFA/TOTP columns on `user`.
- No TOTP library (`otplib`/`speakeasy` absent), no endpoint, no UI. `/settings/security` only exposes **passkeys + password + recovery codes** (read: `settings/security/_components/*`).
- The only OTP in the code is the **portal SMS OTP** for self-service beneficiary accounts (`person-account.service.ts`), a separate portal-JWT flow — it does **not** apply to dashboard staff.
- ⚠️ Misleading copy: the nav labels that page "Passkeys, passwords, 2FA" (`navigation-items.ts:22`, `navigation.tools.ts:15`), but **there is nothing behind the "2FA"** — it is aspirational text.

**Today, staff re-authentication = password + passkey.**

Per the user's instruction ("if 2FA is enabled it must be used"), even though it does not exist today the **seam is left enabled to plug in TOTP (e.g. Google Authenticator) without a refactor**. The methods contract is `{ password, passkey, totp? }` and the modal renders the methods **dynamically** based on what the server returns. Concrete extension points (everything today returns `totp: false` / method absent):
- **Endpoint** `GET /api/auth/reauth/methods` → already includes `totp` in the response shape, returning `false` while no TOTP credential is enrolled.
- **`ReauthStep.tsx`** → maps the method list to UI; adding TOTP = one more case in that map (6-digit input), without touching the state machine.
- **`POST /api/auth/reauth`** → the Zod body is a union by `method`; adding `{ method:'totp', code }` is one more union variant + a verification branch in `reauth.service.ts`.
- **Future enrollment** (generate secret, `otpauth://` QR, TOTP column on `user`) is **out of scope** for this PR: it requires a Prisma migration and an enrollment screen in `/settings/security`. The seam guarantees that work won't force a rewrite of the modal or the endpoint.

**This PR delivers only the two methods that exist today (password + passkey).**

---

## Requirements traceability

> Definitions summarized from usage in this plan (the original brainstorm spec `bs1/` is no longer in the repo). Serves as a legend to read the document cold and verify coverage.

| Code | What it requires (per this plan) | Where it's covered |
|---|---|---|
| REQ-04 | Server-side step-up re-authentication | §2 |
| REQ-05/06/09 | Offline branch + confirmation by name | §1 (`OfflineNameConfirm`), §3 |
| REQ-07 | Force reauth when online | §1 (`confirmation:'auto'`/`'reauth'`, or `requireReauth` for `'none'`/`'type-name'` — see resolution matrix), §5 |
| REQ-10 | Wiring in the per-row beneficiary delete | §5 |
| REQ-11 | Fully configurable modal (content + visual) | §1 (props contract) |
| ADD-01 | State machine + loading/error handling + stale-promise discard | §1 (`useConfirmActionMachine`) |
| ADD-02 | Full accessibility | §1 (Accessibility) |
| ADD-03 | Anti double-submit (3 layers) + opt-in retry | §1 (Anti double-submit protection) |
| ADD-05 | Offline confirmation by typing the name + live validation | §1, §3 |
| ADD-07 | i18n; every text accepts a string or a key | §1 (`ConfirmText`), §4 |
| ADD-08 | Consequences alert — banner spelling out what the action implies | §1 (Consequences alert), §4 |

**Out of scope / verify against the spec:**
- **ADD-04 and ADD-06** — not implemented in this PR (there was no reference in the plan; confirm against the spec whether they are intentional debt or an oversight).
- **REQ-01/02/03/08** — referenced only in aggregate ("REQ-01…11"); they have no explicit mapping above. Before executing, verify that the §1 props contract and the §5 integration cover them, or note them as out of scope.

---

## Architecture — 5 fronts (all in a single PR)

1. **Shared component** — `apps/web/src/components/ConfirmActionDialog/`
2. **Server-side re-auth** — `/api/auth/reauth` (step-up without issuing new tokens)
3. **Offline confirmation** by name — normalization + live validation
4. **i18n** — `confirmModal.*` namespace across the 7 languages
5. **First example consumer** — wiring the modal into the per-row beneficiary delete (REQ-10); the component itself is agnostic to this case

### Reused building blocks (already in the repo)
- `@/components/ui/AppDialog` — canonical PrimeReact Dialog wrapper. Provides `role="dialog"`, `aria-modal`, focus trap, focus restoration, Esc, and disables drag/resize when `closable={false}`. **Mandatory** per `components/AGENTS.md` (do not import `Dialog` directly).
- `useConnectivity()` (`@/hooks/useConnectivity`) → `isOnline` for the online/offline branch (REQ-05/09).
- `useToast()` (`@/context/ToastContext`) — notifications. Never mount a local `<Toast>`.
- Passkey browser: `@/lib/api/passkey.ts` + `@simplewebauthn/browser` (`startAuthentication`).
- Passkey server: `server/auth/passkey.ts` (`startAuthentication`, `finishAuthentication`), `server/repositories/passkey.repository.ts` (`listForUser`, `findById`, `storeChallenge`, `consumeChallenge`, `updateCounterAndUsage`, `countForUser`), `bcryptjs`.
- `withAuth` wrapper (`server/http/with-auth.ts`), `buildContext` (`server/http/context.ts` → `ctx.prisma/redis/logger`, `claims.sub/email`), `json()/fromHttpError()` (`server/http/response.ts`), typed errors (`server/http/errors.ts`), rate-limit (`server/auth/rate-limit.ts` → `checkLoginRate`/`recordLoginFailure`).

---

## 1. Shared component — `apps/web/src/components/ConfirmActionDialog/`

New directory (sibling of `DeleteConfirmDialog.tsx`). Files:

- `ConfirmActionDialog.tsx` — main component (wraps `AppDialog`); supports controlled and declarative (`trigger`) modes.
- `ConfirmActionProvider.tsx` + `useConfirmAction.ts` — provider with a single modal instance + hook with a promise-style API (imperative mode, recommended).
- `useConfirmActionMachine.ts` — internal state machine with `useReducer` (ADD-01).
- `ReauthStep.tsx` — online step-up UI (password / passkey / 2FA seam).
- `OfflineNameConfirm.tsx` — offline name input + live validation (ADD-05).
- `normalize.ts` — text normalization utility (does not exist in the repo today).
- `types.ts`, `index.ts`, `AGENTS.md` (project rule: a new directory carries its own AGENTS.md — use the `new-agents-md` skill).

The provider is mounted **once**, like `ToastContext`. `ConfirmActionProvider` is a **client component** (`'use client'` — it holds React context + state).
> **Resolved (verified 2026-06-16):** `ToastProvider` is mounted in **`apps/web/src/components/Providers.tsx`** (a `'use client'` wrapper rendered by the root `app/layout.tsx`), **not** in `app/(dashboard)/layout.tsx` (which is a Server Component). Mount `<ConfirmActionProvider>` in `Providers.tsx` right alongside `ToastProvider` (inside the existing `QueryProvider → PrimeReactProvider → ToastProvider` chain), so it covers the whole authenticated tree from a confirmed client boundary. Do **not** touch `(dashboard)/layout.tsx`.

### Props contract (ADD-01, REQ-11 — fully configurable)
```ts
type ConfirmText = string | { key: string; values?: Record<string, string | number> };

type ConfirmMachineState =        // state exposed to slots (read-only)
  'idle' | 'confirming' | 'authenticating' | 'submitting' | 'success' | 'error';
type ConfirmSlotCtx = { state: ConfirmMachineState; submitting: boolean; confirmEnabled: boolean };

interface ConfirmActionDialogProps {
  action: () => Promise<void>;         // injected by the parent; the modal manages loading/error (ADD-01)
  onConfirm?: () => void;              // emitted on successful completion
  onCancel?: () => void;               // emitted if the user cancels
  onError?: (error: unknown) => void;  // emitted if execution fails
  // --- open mode (choose ONE; see "Open modes") ---
  visible?: boolean;                   // CONTROLLED mode: the parent owns the state
  onClose?: () => void;                // required in controlled mode (blocked while submitting)
  trigger?: (open: () => void) => React.ReactNode; // DECLARATIVE mode: the component self-manages visible
  // --- content — each text accepts a raw string OR an i18n key (ADD-07, REQ-11) ---
  title?: ConfirmText; description?: ConfirmText;
  consequences?: ConfirmText | ConfirmText[]; // ADD-08: alert-style callout listing what the action implies (irreversibility, affected data); rendered as a severity-colored banner, NOT plain text
  confirmLabel?: ConfirmText; cancelLabel?: ConfirmText;
  content?: React.ReactNode | ((ctx: ConfirmSlotCtx) => React.ReactNode); // rich body slot (ReactNode, NOT an HTML string — XSS)
  footerExtra?: React.ReactNode | ((ctx: ConfirmSlotCtx) => React.ReactNode); // secondary actions next to the buttons
  // --- optional gating of the injected body ---
  // receives the ctx WITHOUT `confirmEnabled` (it is the INPUT used to compute it — see ordering note below)
  canConfirm?: (ctx: Omit<ConfirmSlotCtx, 'confirmEnabled'>) => boolean; // e.g. "I understand" checkbox ticked; governs the confirm button
  // --- confirmation strategy (REQ-04/06/07) — see "Confirmation strategy resolution" for the full matrix ---
  confirmation?: 'none' | 'reauth' | 'type-name' | 'auto'; // 'auto': online→reauth, offline→type-name
  entityName?: string;                 // default expected text + used in copy
  confirmationText?: string;           // alternative expected text if the name is long/hard (ADD-05)
  requireReauth?: boolean;             // ADD reauth in the ONLINE branch for 'none'/'type-name'; ignored for 'auto'/'reauth' (already implied)
  // --- visual (REQ-11) ---
  severity?: 'danger' | 'warning' | 'info'; // default 'danger'
  size?: 'sm' | 'md' | 'lg';
  confirmButtonProps?: React.ComponentProps<typeof Button>; // Button = 'primereact/button'; fine-grained tweaks (icon/className/etc.)
  confirmCooldownMs?: number;          // optional confirm-button countdown (keys cooldown.*)
}
```

> **Slot ctx ordering (fixes the circular `confirmEnabled`):** the modal first evaluates `canConfirm(ctx-without-confirmEnabled)` together with the active confirmation gate (reauth/type-name passed?) to compute the final `confirmEnabled`. Only then are `content`/`footerExtra` rendered, and *they* receive the full `ConfirmSlotCtx` including that resolved `confirmEnabled`. So `canConfirm` is an **input** to `confirmEnabled`; `content`/`footerExtra` are **consumers** of it. No cycle.

### Confirmation strategy resolution (`confirmation` × `requireReauth` × connectivity)
Reauth needs the network, so **offline never reauths** — it degrades to type-name. `requireReauth` only *adds* reauth to the online branch where it isn't already implied. Full matrix:

| `confirmation` | Online | Offline |
|---|---|---|
| `'none'` | nothing, **or reauth** if `requireReauth` | nothing (can't reauth offline; if `requireReauth`, degrade to **type-name**) |
| `'reauth'` | reauth (`requireReauth` redundant) | **type-name** (reauth impossible offline — documented degrade) |
| `'type-name'` | type-name, **preceded by reauth** if `requireReauth` | type-name |
| `'auto'` | reauth (`requireReauth` redundant → ignored) | type-name |

- **`requireReauth` is only meaningful with `'none'` and `'type-name'`.** With `'auto'`/`'reauth'` it is a no-op (online already reauths) — the component ignores it and warns in dev to avoid the false impression of two independent gates.
- **Offline degrade is explicit:** any strategy that would require reauth falls back to type-name offline and shows the offline banner. If `entityName`/`confirmationText` is also absent offline, the modal refuses to confirm (fail-closed) and surfaces `confirmModal.offline.noTarget` rather than silently allowing the action.

### Open modes (how the modal is invoked)
One core, **three ways to open it** — the consumer picks based on the call-site:

1. **Imperative (recommended default)** — `useConfirmAction()` (hook) + `<ConfirmActionProvider>` mounted once in the dashboard layout. The provider keeps **a single instance** of the modal and exposes a promise-style API:
   ```tsx
   const confirm = useConfirmAction();
   const ok = await confirm({ title: 'confirmModal.deleteUser', action: () => deleteUser(id), confirmation: 'auto' });
   if (ok) toast.success(...);
   ```
   Reads linearly, no `useState`/`<Dialog>` per screen, focus and accessibility centralized. **Best for** row actions, menu items, bulk, any async handler — the "call it directly" case.
   - **Promise contract (explicit):** `confirm()` resolves `true` **only** on a successful `action()`, and `false` on cancel/close. It **never rejects** — an `action()` failure is shown inside the modal (error id + Retry, ADD-03) and only resolves (`true`/`false`) once the user finishes or gives up. So call-sites do `if (await confirm(...))` with **no** try/catch around it. (Optional `onError` still fires for logging.)
   - **Single-flight (concurrency):** the provider holds **one** modal instance. A second `confirm()` while one is already open resolves `false` immediately and logs a dev warning — it does **not** queue, replace, or stack. Callers that need to confirm N items must `await` sequentially.
2. **Declarative with `trigger`** — the component self-manages `visible`; the consumer fully controls the button via a render-prop (variant, icon, position):
   ```tsx
   <ConfirmActionDialog trigger={(open) => <Button severity="danger" onClick={open}>Delete</Button>} action={...} />
   ```
   **Best for** a declarative button in a toolbar/card.
3. **Controlled** — the parent owns `visible` + `onClose`. **Escape hatch** for integrating into an existing state machine (see use case 6).

> Rule: pass `trigger` **or** `visible/onClose`, never both (validated in dev with a warning). The imperative mode uses neither — the provider manages it.

### Consequences alert (ADD-08 — "what this action implies")
A dedicated, **component-owned** alert block that spells out the consequences of confirming (e.g. "This action is irreversible", "N linked records will be deleted", "Beneficiaries lose portal access"). It is **not** a free slot — the component renders it with a fixed, accessible structure so every consumer gets a consistent, hard-to-miss warning:
- **Prop:** `consequences?: ConfirmText | ConfirmText[]`. A single text renders one line; an array renders a bulleted list (each item is a `ConfirmText`, so string or i18n key — ADD-07).
- **Visual:** a callout banner colored by `severity` (`danger`→red, `warning`→amber, `info`→blue) with the matching severity icon (`pi-exclamation-triangle` / `pi-info-circle`), placed **between `description` and the confirmation step** (reauth/type-name), above the injected `content` slot. Uses existing token classes; no new design primitives.
- **Accessibility:** the banner carries `role="alert"` so screen readers announce the consequences when the modal opens (complements `aria-describedby` on the description). Icon is `aria-hidden`; the text carries the meaning.
- **Default:** when `consequences` is omitted, nothing renders (no empty box). When `severity:'danger'` and no `consequences` is given, the component does **not** invent text — consumers opt in explicitly. (A consumer may still pass a generic `confirmModal.consequences.irreversible` key for the common "this cannot be undone" case.)
- **Relation to `description`/`content`:** `description` = what you're about to do (neutral); `consequences` = the alert of what it implies (severity-colored, scannable); `content` = arbitrary rich body (lists, checkbox). They compose; none replaces another.

### Content and functionality injection (slots)
- `content` accepts a **`ReactNode`** or a render-prop `(ctx) => ReactNode` that receives the machine state → it can disable/react while `submitting`. For rich content (list of affected entities, "I understand the consequences" checkbox, legal notice). **Never an HTML string** (`dangerouslySetInnerHTML` forbidden — XSS + breaks i18n).
- `canConfirm(ctx)` governs the confirm button from the injected body (e.g. require the checkbox ticked) **without** the consumer touching the state machine.
- `footerExtra` adds secondary actions (e.g. "View details") next to Cancel/Confirm.
- The critical structure (title, severity icon, **consequences alert**, buttons, reauth/offline step, focus, locks) **is always owned by the component** — the slot goes in the body, after `description` and the consequences alert and before the confirmation step. This way custom content never breaks accessibility or the anti double-submit. Body order: `title → description → consequences alert → content slot → confirmation step (reauth/type-name) → footer`.

### State machine (ADD-01)
States: `idle → confirming → authenticating → submitting → success | error`; `error → submitting` (retry); any → reset on reopen.
- `submitting`: both buttons disabled, spinner, **close blocked** via X / overlay / Esc → show `confirmModal.lockedClose` (ADD-01).
- `success`: auto-close + emits `onConfirm`.
- `error`: message + **error reference id** + explicit **Retry** button (opt-in, no automatic retry, ADD-03); each retry restarts the protection cycle.

### Anti double-submit protection (ADD-03 — 3 layers)
1. **UI**: the confirm button is disabled on the first `submitting` render.
2. **Logic**: `action` stored in a `ref` + an `inFlight` guard — extra calls are silently ignored.
3. **Promise**: a `runId` (ref) is incremented on every open/close; when `action()` resolves, if `runId` changed (modal closed/reopened) the result is **discarded** — `onConfirm`/`onError` is not called (this also satisfies ADD-01's stale-promise cleanup).

### Accessibility (ADD-02)
- `AppDialog` already provides `role="dialog"`, `aria-modal`, focus trap, focus restoration on close, Esc handling and a modal mask (inert background). Add `aria-labelledby` (title) and `aria-describedby` (description) via the `AppDialog` `id` + `pt`.
- On open → focus the first interactive element (`focusOnShow` / autofocus on the offline input or on Cancel).
- While `submitting`: `closable={false}` + `closeOnEscape={false}` (AppDialog disables drag/resize when not closable).

---

## 2. Server-side re-auth (online step-up) — REQ-04/07

**Token-less** verification, **scoped to the current session** (it must NOT issue login cookies like the email-scoped endpoints `/api/auth/passkey/authenticate/*`). All under `apps/web/src/app/api/auth/reauth/`:

- `GET  /api/auth/reauth/methods` — `withAuth`. Returns `{ password: boolean, passkey: boolean, totp: false }` for the current user (`claims.sub`). Tells the modal which methods to show.
- `POST /api/auth/reauth/passkey/start` — `withAuth` **+ CSRF** (it mutates state — stores a challenge — so it gets the same CSRF guard as `POST /reauth`). Generates WebAuthn assertion options scoped to the current user; challenge stored with `storeChallenge(prisma, userId, 'reauth', challenge)`. Reuses `startAuthentication(creds)` + `listForUser`.
- `POST /api/auth/reauth` — `withAuth` + CSRF. Zod `.strict()` body `{ method:'password', password }` | `{ method:'passkey', response }`. Verifies (`bcrypt.compare` against `user.password`, or `finishAuthentication` + `consumeChallenge(...,'reauth')` + `updateCounterAndUsage` anti-replay) and returns `{ verified: true }`.
  - **Rate-limit on a dedicated bucket** keyed `reauth:${claims.sub}`, **not** the shared login bucket. Reusing `checkLoginRate`/`recordLoginFailure` directly with `claims.email` would let failed reauths lock the user out of **login** (same bucket) — and reauth is invoked far more often (e.g. deleting several rows).
    > ⚠️ **Correction (verified 2026-06-16):** `checkLoginRate`/`recordLoginFailure` in `server/auth/rate-limit.ts` are **not** parameterizable — their `RateLimiterRedis` instances carry **hard-coded** `keyPrefix` values (`rl:login:ip`, `rl:login:fail-email-ip`, `rl:login:fail-email-global`) and expose no key/namespace argument. There is **no** primitive to "reuse with a distinct key". **Do this instead:** add a **new** `RateLimiterRedis` instance in `rate-limit.ts` with `keyPrefix: 'rl:reauth:user'` (mirroring the existing config) plus a small `checkReauthRate(userId)` / `recordReauthFailure(userId)` pair, and call those from `reauth.service.ts`. This keeps the reauth bucket fully isolated from login by construction.

New files: `server/services/reauth.service.ts` (reuses passkey verify + repos + bcrypt), `server/http/schemas/reauth.ts` (Zod `.strict()`). Small tweaks: (a) add `'reauth'` to the `ChallengeType` union in `passkey.repository.ts` (the `passkey_challenge.type` column is `String @db.VarChar(30)`, no DB enum → no migration); (b) add the dedicated reauth limiter + helpers in `server/auth/rate-limit.ts` (per the correction above).

Follows `server-layer.md` (Route → Service → Repository) and `security.md` (rate-limit, generic errors in prod, do not log secrets).

Client: hook `apps/web/src/hooks/useReauth.ts` — `getMethods()`, `verifyPassword()`, `verifyPasskey()` (start → `@simplewebauthn/browser` → POST reauth). `ReauthStep.tsx` consumes it.

> ### ⚠️ Security decision / known debt
> The reauth endpoint confirms identity for the step-up, but **the delete does NOT require proof of recent reauth**: they are two independent calls. The destructive action does **re-check ACL** on the server (`deleteBeneficiaryService` already enforces `beneficiary:* delete`, office-scope and soft-delete), so an attacker with a valid session gains no privileges — but a successful reauth is not cryptographically bound to the delete that follows it.
> **Future hardening (out of scope, note it in the component's AGENTS.md):** have reauth issue a short-lived nonce that the delete must resend and the server consume. Decided to defer to keep this PR scoped.

---

## 3. Offline confirmation — REQ-05/06/09 + ADD-05

- `useConnectivity().isOnline` decides the branch. `confirmation:'auto'` → online uses `ReauthStep`, offline uses `OfflineNameConfirm`. Offline banner via `confirmModal.offline.banner`.
- `normalize.ts`: `s.toLowerCase().trim().replace(/\s+/g,' ').normalize('NFD').replace(/[̀-ͯ]/g,'')` (handles es/Aymara/Quechua diacritics). Both the expected value (`confirmationText ?? entityName`) and what is typed pass through the same normalization before comparison.
- Live validation (ADD-05): neutral border while typing; **green border + check icon** and confirm button enabled on match (normalized); **red border + helper text** after a failed attempt/blur.
- `action()` still runs on confirm; if the delete is queued via the offline outbox, that is the consumer's responsibility (the modal owns only the confirmation UX).

---

## 4. i18n — ADD-07

New `confirmModal.*` namespace (convention: dot-path namespaces). **Note (verified 2026-06-16):** `i18n/request.ts` sets `DEFAULT_LOCALE='es'` as the runtime **display** default, but `scripts/i18n-sync.ts` uses **English (`en.json`)** as the **translation base**. So author the canonical keys/values in **`en.json`** and run `pnpm i18n:sync` to propagate; `es.json` is one more target, not the source. Keys (mapping the spec's `modal.confirm.*`):
`title.default`, `description.default`, `button.confirm`, `button.cancel`, `button.retry`, `cooldown.waiting`, `cooldown.ready`, `offline.banner`, `offline.inputHint`, `offline.noTarget`, `submitting.hint`, `error.reference`, `lockedClose`, `consequences.title` (the "What this implies" heading above the alert list), `consequences.irreversible` (reusable generic "This action cannot be undone"), plus `reauth.password.label`, `reauth.passkey.cta`, `reauth.error`.

- Add to `apps/web/messages/en.json` (the translation base — top-level, next to `common`) and propagate to the other 6 locales (`ar/de/es/fr/it/pt`) via the `add-translation-key` skill / `pnpm i18n:sync`. Remember: at runtime the **DB** is the source of truth (latest published snapshot, deep-merged on top); the JSON is the build fallback.
- All consumer-configurable texts accept a string OR an i18n key (resolve `ConfirmText` in the component).

---

## 5. First example consumer — per-row beneficiary delete (REQ-10)

> Reference use case to validate the component contract, **not** part of the component. Any other module integrates the same way: via `useConfirmAction()` (imperative) or by mounting `<ConfirmActionDialog/>` (declarative/controlled), passing its own `action` + texts.

Edit `apps/web/src/app/(dashboard)/beneficiaries/beneficiary-list-client.tsx` using the **imperative mode** (recommended — no local state):
- **Add two imports not present today (verified 2026-06-16):** `useConfirmAction` (new) and `useToast` from `@/context/ToastContext`. The current row delete neither confirms nor toasts — both are introduced here. `deleteBeneficiary` is already imported from `@/lib/api/beneficiary`; `queryClient` is available via `useQueryClient()`.
- The delete `RowAction.onClick` (today `await deleteBeneficiary(row.id)` at line 79) now calls `useConfirmAction()`:
  ```tsx
  const confirm = useConfirmAction();
  const toast = useToast();                 // not imported in this file today — add it
  const queryClient = useQueryClient();
  // row action onClick:
  const ok = await confirm({
    action: () => deleteBeneficiary(row.id),
    entityName: [row.firstName, row.lastName].filter(Boolean).join(' '),
    consequences: 'confirmModal.consequences.irreversible', // ADD-08: alert what the delete implies
    confirmation: 'auto', severity: 'danger',  // 'auto' already does online→reauth (REQ-07), offline→type-name; no requireReauth needed
  });
  if (ok) { toast.success(t('beneficiaries.delete.success')); queryClient.invalidateQueries({ queryKey: ['beneficiaries','list'] }); } // DataBrowser uses [moduleId,'list']
  ```
- No need to mount `<ConfirmActionDialog/>` here: the `Providers.tsx` provider already holds the instance. (The §1 controlled mode remains an alternative if needed in the future.)
- **No changes**: bulk delete, DMS and all uses of `DeleteConfirmDialog`/`useConfirmDelete`.

---

## Use cases (how other modules consume it)

These show the component is generic and that the three modes cover the real call-sites:

1. **Simple delete from a row action (imperative)** — the §5 case:
   ```tsx
   const confirm = useConfirmAction();
   onClick: async () => {
     if (await confirm({ entityName: fullName, action: () => deleteBeneficiary(id), confirmation: 'auto' }))
       invalidate(['beneficiaries','list']);
   }
   ```
2. **Administrative action with mandatory reauth (imperative)** — rotate API key, purge cache, force global logout:
   `confirm({ title: 'confirmModal.rotateKey', confirmation: 'reauth', severity: 'danger', action: rotate })` (`'reauth'` already forces it online; degrades to type-name offline).
3. **Declarative toolbar button (`trigger`)** — "Publish report" / "Unpublish":
   `<ConfirmActionDialog trigger={(open) => <Button onClick={open}>Unpublish</Button>} severity="warning" action={unpublish} />`.
4. **Rich content + gating (`content` + `canConfirm`)** — cascade delete affecting linked entities:
   ```tsx
   confirm({
     title: 'confirmModal.deleteForm',
     consequences: [                                        // ADD-08: alert of what it implies
       'confirmModal.consequences.irreversible',
       { key: 'forms.delete.affected', values: { count: linkedDocs.length } },
     ],
     content: <AffectedList items={linkedDocs} />,         // ReactNode, never an HTML string
     canConfirm: () => acknowledged,                        // "I understand" checkbox inside content
     confirmation: 'type-name', entityName: form.name, action: () => deleteForm(form.id),
   })
   ```
5. **Non-destructive action, no reauth or name (`confirmation: 'none'`)** — lightweight confirmation like "Send now?":
   `confirm({ title: 'confirmModal.sendNow', confirmation: 'none', severity: 'info', action: send })`.
6. **Integration into an existing state machine (controlled)** — a wizard that already owns its `visible`: mount `<ConfirmActionDialog visible={step==='confirm'} onClose={...} />`.

## Files

**New**
- `apps/web/src/components/ConfirmActionDialog/{ConfirmActionDialog,ConfirmActionProvider,ReauthStep,OfflineNameConfirm}.tsx`
- `apps/web/src/components/ConfirmActionDialog/{useConfirmAction,useConfirmActionMachine,normalize,types,index}.ts`
- `apps/web/src/components/ConfirmActionDialog/AGENTS.md`
- `apps/web/src/hooks/useReauth.ts`
- `apps/web/src/server/services/reauth.service.ts`
- `apps/web/src/server/http/schemas/reauth.ts`
- `apps/web/src/app/api/auth/reauth/route.ts`, `.../reauth/methods/route.ts`, `.../reauth/passkey/start/route.ts`

**Modified**
- `apps/web/src/app/(dashboard)/beneficiaries/beneficiary-list-client.tsx`
- `apps/web/src/components/Providers.tsx` (mount `<ConfirmActionProvider>` next to `ToastProvider` — confirmed client boundary)
- `apps/web/src/server/auth/rate-limit.ts` (add the dedicated `rl:reauth:user` limiter + `checkReauthRate`/`recordReauthFailure` — the existing login limiters are not parameterizable)
- `apps/web/src/server/repositories/passkey.repository.ts` (add `'reauth'` to `ChallengeType`)
- `apps/web/messages/es.json` (+ 6 synced locales)
- `apps/web/src/components/AGENTS.md` (list the new shared component)

---

## Risks and rollback

- **Sensitive surface (`/api/auth/*`).** This PR adds routes under auth. The reauth endpoints are **additive** (they don't touch existing login/passkey), so a bug in reauth doesn't degrade normal authentication. The only change to shared code is adding `'reauth'` to the `ChallengeType` union (no migration, string column).
- **Modal failure mode.** If `reauth/methods` or verification fails, the modal shows error + Retry and **does not run `action()`** → the delete simply doesn't happen (fail-closed). There is no delete without confirmation; the worst case is the user can't delete until the failure is resolved.
- **Large single-commit PR.** Auth + shared component + i18n + integration ship together (explicit decision). Trade-off: denser review. Mitigation: the diff is mostly isolated new files; the only careful-review points are the wiring in `beneficiary-list-client.tsx` and the passkey repo.
- **Rollback.** Reverting the whole PR restores the per-row delete to its current behavior (no confirmation). There is no persisted state or migration to undo.

## Verification

1. **Static**: `pnpm typecheck` + `pnpm lint` + `pnpm build` clean. No `any` (rule), no hardcoded strings, no importing `src/server/*` from `'use client'` files.
2. **Unit (vitest, pattern already in the repo)**: `normalize.ts` (diacritics/spaces incl. Aymara/Quechua samples); reducer transitions incl. submitting lock + stale-promise discard (ADD-01/03); reauth Zod schema.
3. **API**: `reauth/route.test.ts` covering correct/incorrect password, passkey verify, 401 without session, CSRF rejection on both POSTs, and rate-limit on the **dedicated `reauth:${sub}` bucket** (assert a reauth lockout does **not** consume the login bucket) — mirroring the existing `app/api/**/route.test.ts`.
4. **E2E (Playwright MCP, against the dev stack)**: beneficiary list → per-row delete opens the modal; online → reauth (password) → delete ok + row disappears; offline (toggle connectivity) → type-name validation (red→green) → confirm; submitting lock (Esc/overlay/X); the double-click guard fires only once.
5. **Manual**: bring up the app (skill `run`), exercise online reauth password + passkey and offline type-name; verify focus trap + focus restoration and screen-reader labels.

At the end: commit on the branch derived from `feat/reports-development` and **a single PR** to `master`.
