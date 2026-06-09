# ADR-0042: Beneficiary Portal v2 Architecture

**Date:** 2026-06-09  
**Status:** Accepted  
**Branch:** feat/beneficiary-portal-v2

## Context

The v1 beneficiary portal was a minimal read-only shell using magic-link + OTP auth.
v2 replaces it with a full-featured self-service portal.

## Decisions

### Auth: username/password replacing magic-link + OTP

**Rationale:** OTP adds friction; beneficiaries need persistent sessions. The
`sessionVersion` watermark on `beneficiary` gives us token revocation without
a token blocklist.

### beneficiary IS the v2 auth subject (not person_account)

**Rationale:** v1 used `person_account.id` as JWT subject. v2 mints JWTs with
`sub === beneficiaryId`, enabling `with-portal-auth.ts` to detect v2 tokens
(sub === beneficiaryId) vs legacy tokens (sub = person_account.id) without
breaking active v1 sessions during the cut-over.

### Portal-scoped CSS (`.portal-root`, not `--g-*`)

**Rationale:** Staff design system uses `--g-*` tokens from the Lara PrimeReact
theme. Portal has a distinct visual identity. Scoping under `.portal-root` prevents
token leakage in either direction.

### PrimeReact not used for portal UI

**Rationale:** Portal UI kit (`src/components/portal/ui/`) is a thin set of
styled primitives using portal CSS vars directly. This gives pixel-fidelity to
the prototype without fighting PrimeReact's default chrome.

### Portal dark mode via `data-portal-mode` (independent of staff `data-mode`)

**Rationale:** Beneficiaries control their own theme preference without affecting
staff UI.

### Onboarding wizard as a blocking gate

**Rationale:** Portal layout.tsx checks `onboardingCompletedAt` server-side and
redirects. This guarantees no module page renders for incomplete profiles.

### AI assistant: read-only, 30/hr rate limit

**Rationale:** Prevents misuse while providing useful Q&A. Tool execution is
scoped strictly to the JWT beneficiaryId — no cross-tenant data possible.

## Consequences

- v1 magic-link/OTP routes (`/api/auth/portal/magic-link`, `/api/auth/portal/verify`)
  remain live until all active sessions expire. New sessions use v2 auth only.
- `person_account` rows are not deleted; they remain for v1 session compatibility.
- Visual regression suite required per §4.2 before merging to main.
