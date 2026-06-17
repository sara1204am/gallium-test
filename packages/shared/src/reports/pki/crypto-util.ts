import crypto from 'node:crypto';

// Symmetric encryption helper for at-rest secrets (e.g. P12 bundles) stored in
// the DB. AES-256-CBC over raw Buffers (so a full P12 blob round-trips), keyed by
// scrypt(passphrase, salt). Output is base64 of `salt | iv | ciphertext`.
//
// Lives in @ga10/shared so BOTH the web app and the worker sign in-process with
// the same implementation (no cross-app duplication). Imported only by server /
// worker code via the deep subpath — never re-exported from the package index, so
// it never reaches the client bundle.

const ALGORITHM = 'aes-256-cbc';
const KEY_LENGTH = 32; // 256-bit key
const IV_LENGTH = 16;
const SALT_LENGTH = 16;

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return crypto.scryptSync(passphrase, salt, KEY_LENGTH);
}

/** Encrypt arbitrary bytes with a passphrase. Returns base64 of `salt | iv | ciphertext`. */
export function encryptPrivateKey(buf: Buffer, passphrase: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(buf), cipher.final()]);
  return Buffer.concat([salt, iv, ciphertext]).toString('base64');
}

/** Reverse of {@link encryptPrivateKey}. */
export function decryptPrivateKey(ciphertext: string, passphrase: string): Buffer {
  const raw = Buffer.from(ciphertext, 'base64');
  const salt = raw.subarray(0, SALT_LENGTH);
  const iv = raw.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const data = raw.subarray(SALT_LENGTH + IV_LENGTH);
  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
