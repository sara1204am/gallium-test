# AGENTS.md — components/ConfirmActionDialog

Shared, **domain-agnostic** modal to confirm any critical/destructive action
(deletes, irreversible state changes, sensitive admin ops) in any module. It
receives the action + texts via props and knows nothing about the entity.

## Which confirmation primitive to use

Three patterns coexist — pick by need:

1. **`DeleteConfirmDialog` + `useConfirmDelete`** (`../DeleteConfirmDialog.tsx`,
   `@/hooks/useConfirmDelete`) — simple yes/no delete confirm. No reauth, no
   offline, no anti-double-submit.
2. **DataBrowser's internal `ConfirmDialog`** (`../DataBrowser/`) — powers the
   **bulk** `BulkAction.confirm` path only.
3. **`ConfirmActionDialog` (this)** — when you need any of: step-up
   re-authentication, offline confirm-by-name, a state machine with submitting
   lock + error/retry, anti double-submit, a consequences alert, or full a11y.

Consolidating 1/2 into this is explicitly out of scope; do not refactor them.

## Open modes

- **Imperative (default)** — `const confirm = useConfirmAction();` then
  `if (await confirm({ action, ... })) {…}`. Needs `<ConfirmActionProvider>`
  mounted once (it is, in `components/Providers.tsx`). Resolves `true` only on a
  successful `action()`, `false` on cancel/close. **Never rejects** — no
  try/catch needed. Single-flight: a concurrent `confirm()` resolves `false`.
- **Declarative** — `<ConfirmActionDialog trigger={(open) => <Button onClick={open}/>} action={…} />`.
  Self-manages visibility.
- **Controlled** — `<ConfirmActionDialog visible={…} onClose={…} />`. Escape
  hatch to integrate into an existing state machine.

Pass `trigger` **or** `visible/onClose`, never both (dev warns).

## Confirmation strategy (`confirmation` × `requireReauth` × connectivity)

`'none' | 'reauth' | 'type-name' | 'auto'`. Reauth needs the network, so
**offline never reauths** — it degrades to type-name. `requireReauth` only adds
reauth to the online branch for `'none'`/`'type-name'` (no-op for `'auto'`/`'reauth'`,
dev-warns). If type-name is required offline but no `entityName`/`confirmationText`
is given, the modal fails closed (`offline.noTarget`).

## Consequences alert (ADD-08)

`consequences?: ConfirmText | ConfirmText[]` renders a severity-colored,
`role="alert"` callout between the description and the confirmation step. A
single text → one line; an array → bulleted list. Component-owned (not a slot)
so the warning is consistent and accessible. Generic
`confirmModal.consequences.irreversible` key is available for the common case.

## Files

- `ConfirmActionDialog.tsx` — main component (wraps `AppDialog`).
- `ConfirmActionProvider.tsx` / `useConfirmAction.ts` — single-instance provider + imperative hook.
- `useConfirmActionMachine.ts` — pure `useReducer` state machine (ADD-01).
- `ReauthStep.tsx` — online step-up (password / passkey; totp seam).
- `OfflineNameConfirm.tsx` — offline confirm-by-name + live validation.
- `normalize.ts` — diacritic/space-tolerant normalization (es/Aymara/Quechua).
- `types.ts`, `index.ts`.

## Server seam (step-up reauth)

Verified against `/api/auth/reauth` (+ `/methods`, `/passkey/start`). Client hook:
`@/hooks/useReauth`. Methods are rendered dynamically from
`GET /api/auth/reauth/methods` (`{ password, passkey, totp:false }`), so adding
TOTP later is one UI case + one Zod union variant — no machine rewrite.

**Known debt (deferred):** a successful reauth is NOT cryptographically bound to
the action that follows (two independent calls). The action re-checks ACL
server-side, so a valid session gains no privileges. Future: reauth issues a
short-lived nonce the action must resend and the server consumes.

## Conventions

- All visible text via `useTranslations()` — every text prop accepts a raw
  string **or** an i18n key (`ConfirmText`). Keys live under `confirmModal.*`.
- Never import from `src/server/*`. `content` is a `ReactNode`, never an HTML
  string (no `dangerouslySetInnerHTML`).
- Modals wrap `@/components/ui/AppDialog` (a11y, focus trap, lock).

## Read first

- `.claude/rules/react-patterns.md`, `.claude/rules/i18n.md`, `.claude/rules/security.md`
