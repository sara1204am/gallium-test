# AGENTS.md — apps/web/src/server/mailer

**SERVER-ONLY** — never imported from a `'use client'` file. nodemailer + SMTP.

> Thin transactional-email wrapper + plain-TS render functions. One `send()`
> entry point; one `render*` function per email type.

## Critical files

- `index.ts` — `send({ to, subject, text, html? })` over a lazily-built
  nodemailer `Transporter` (host/port/auth from `env.SMTP_*`). When `SMTP_HOST`
  is unset **or** the send throws, it logs a warning and resolves
  `{ delivered: false }` instead of rejecting — the caller keeps a constant
  response so send-time differences can't leak email enumeration.
- `templates/` — one render module per email; each exports a
  `render<Name>(ctx)` returning `{ subject, text, html }` (plain template
  strings, no Handlebars here):
  - **Staff/auth** — `invitation.ts`, `password-reset.ts`,
    `passkey-recovery.ts`.
  - **Bug reports** — `bug-assigned.ts`, `bug-resolved.ts`.
  - **Portal** — `portal-invitation.ts`, `portal-credentials.ts`,
    `portal-verify-email.ts`, `portal-reset-password.ts`,
    `portal-account-locked.ts`, `portal-deletion-request.ts`.

## Pattern

Services build the context, call `render<Name>(ctx)`, then pass the result to
`send()`. Treat `{ delivered: false }` as non-fatal in security-sensitive flows
(recovery, reset) — never branch the user-visible response on it.

## Talks to

External SMTP server only (no Prisma, no Redis). For high-volume / retryable
mail, prefer the `email` BullMQ queue (`../queues/email.queue.ts`).

## Read first

- `.claude/rules/security.md` (email enumeration, secret handling)
