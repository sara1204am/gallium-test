# AGENTS.md — apps/web/src/server/crypto

**SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto only.

## Purpose

Thin re-export of the canonical AES-256-GCM secret encryption helper. The
implementation lives in the shared package (`@ga10/shared/crypto/secret`,
source: `packages/shared/src/crypto/secret.ts`) so `apps/web` (encrypt on save)
and `apps/worker` (decrypt to build a per-user LLM client) agree on the
ciphertext format. This wrapper exists only to keep existing
`@/server/crypto/encrypt` import paths working.

## Key files

- `encrypt.ts` — `export * from '@ga10/shared/crypto/secret'`. No local logic.
- `encrypt.test.ts` — round-trip + missing-key tests against the re-exports.

## Re-exported symbols (defined in the shared package)

- `encryptSecret(plaintext)` / `decryptSecret(payload)`
- `isEncryptionConfigured()`
- `EncryptionKeyMissingError`

## Critical files

- `encrypt.ts` — do NOT add logic here; change the shared source instead so
  web and worker stay byte-compatible.
