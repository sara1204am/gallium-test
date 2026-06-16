// AES-256-GCM symmetric encryption for at-rest secrets (the per-user BYO
// provider API key). Key comes from `AI_API_KEY_ENCRYPTION_KEY` (64 hex chars =
// 32 bytes). Ciphertext is `gcm1.<base64(iv|tag|ciphertext)>` — self-describing
// + versioned. Server-only (node:crypto). Used by both apps/web (encrypt on
// save) and apps/worker (decrypt to build a per-user LLM client).
//
// NOTE: kept out of the package index (`@ga10/shared`) and exposed only via the
// `@ga10/shared/crypto/*` subpath so node:crypto never reaches the client bundle.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;
const PREFIX = 'gcm1.';

export class EncryptionKeyMissingError extends Error {
  constructor() {
    super('AI_API_KEY_ENCRYPTION_KEY is not configured');
    this.name = 'EncryptionKeyMissingError';
  }
}

export function isEncryptionConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY_ENCRYPTION_KEY);
}

function getKey(): Buffer {
  const hex = process.env.AI_API_KEY_ENCRYPTION_KEY;
  if (!hex) throw new EncryptionKeyMissingError();
  const key = Buffer.from(hex, 'hex');
  if (key.length !== 32) {
    throw new Error('AI_API_KEY_ENCRYPTION_KEY must be 32 bytes (64 hex characters)');
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString('base64');
}

export function decryptSecret(payload: string): string {
  if (!payload.startsWith(PREFIX)) throw new Error('unrecognised ciphertext format');
  const buf = Buffer.from(payload.slice(PREFIX.length), 'base64');
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const ciphertext = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv(ALGO, getKey(), iv, { authTagLength: TAG_LEN });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
