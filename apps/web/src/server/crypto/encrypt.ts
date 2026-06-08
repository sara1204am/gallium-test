// AES-256-GCM secret encryption — canonical implementation lives in the shared
// package so apps/web (encrypt on save) and apps/worker (decrypt to build a
// per-user LLM client) agree on the ciphertext format. Re-exported here to keep
// existing `@/server/crypto/encrypt` imports working.
export * from '@ga10/shared/crypto/secret';
