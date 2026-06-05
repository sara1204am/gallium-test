// At-rest encryption scaffold (Sync v2 / F4, AUTH-006).
//
// AES-GCM (Web Crypto) helpers for encrypting sensitive values before they are
// written to client-side storage (e.g. the SW auth cache below). In Sync v2
// this is a *scaffold*: the module is fully functional and tested, but the SW
// auth-token cache that consumes it is OPT-IN (v2.1 feature) — the tokens still
// live only in httpOnly cookies for v2. Shipping the crypto now keeps the v2.1
// rollout to a pure wiring change.
//
// Key material: a per-device 256-bit seed persisted in localStorage under
// `ga10_kdf_seed`. The encryption key is derived from that seed via SHA-256
// (PBKDF2 would add cost with no benefit here — the seed is already 256 bits of
// CSPRNG output, not a low-entropy password). This is NOT a defence against an
// attacker with full localStorage access; it raises the bar against casual
// inspection / IndexedDB/CacheStorage dumps and decouples the at-rest blob from
// the plaintext token.

export const KDF_SEED_KEY = 'ga10_kdf_seed';

const ALGO = 'AES-GCM';
const IV_BYTES = 12;

/** A ciphertext envelope. `iv` and `ct` are base64url-encoded. */
export interface EncryptedBlob {
  v: 1;
  iv: string;
  ct: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Returns an ArrayBuffer-backed view so the result satisfies Web Crypto's
// `BufferSource` (which excludes SharedArrayBuffer-backed views under TS 5.7's
// stricter typed-array generics).
function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Read (and lazily create) the per-device KDF seed from localStorage. Returns a
 * base64url string. In contexts without localStorage (e.g. the SW), pass the
 * seed in explicitly via `deriveKey`.
 */
export function getOrCreateKdfSeed(): string {
  const existing = globalThis.localStorage?.getItem(KDF_SEED_KEY);
  if (existing) return existing;
  const seed = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  try {
    globalThis.localStorage?.setItem(KDF_SEED_KEY, seed);
  } catch {
    // best-effort; a non-persisted seed still works for the session.
  }
  return seed;
}

/** Derive a non-extractable AES-GCM CryptoKey from a base64url seed string. */
export async function deriveKey(seed: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(seed));
  return crypto.subtle.importKey('raw', material, { name: ALGO }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** Encrypt a UTF-8 string with AES-GCM. Returns a self-describing envelope. */
export async function encrypt(plaintext: string, key: CryptoKey): Promise<EncryptedBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(IV_BYTES)));
  const ctBuf = await crypto.subtle.encrypt(
    { name: ALGO, iv },
    key,
    encoder.encode(plaintext),
  );
  return { v: 1, iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(ctBuf)) };
}

/** Decrypt an envelope produced by `encrypt`. Throws on tamper / wrong key. */
export async function decrypt(blob: EncryptedBlob, key: CryptoKey): Promise<string> {
  const ptBuf = await crypto.subtle.decrypt(
    { name: ALGO, iv: fromBase64Url(blob.iv) },
    key,
    fromBase64Url(blob.ct),
  );
  return decoder.decode(ptBuf);
}

/** Convenience: encrypt with the device seed (derives the key per call). */
export async function encryptWithSeed(plaintext: string, seed: string): Promise<EncryptedBlob> {
  return encrypt(plaintext, await deriveKey(seed));
}

/** Convenience: decrypt with the device seed. */
export async function decryptWithSeed(blob: EncryptedBlob, seed: string): Promise<string> {
  return decrypt(blob, await deriveKey(seed));
}
