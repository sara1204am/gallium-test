// AUTH-006 — at-rest AES-GCM crypto scaffold.
import { describe, expect, it } from 'vitest';
import {
  type EncryptedBlob,
  decrypt,
  decryptWithSeed,
  deriveKey,
  encrypt,
  encryptWithSeed,
} from '@/lib/crypto/at-rest';

const SEED = 'dGVzdC1zZWVkLTMyLWJ5dGVzLWZvci1hZXMtZ2Nt'; // arbitrary base64url

describe('at-rest encrypt/decrypt', () => {
  it('produces AES-GCM ciphertext that round-trips back to the plaintext', async () => {
    const key = await deriveKey(SEED);
    const plaintext = JSON.stringify({ access: 'a.b.c', refresh: 'opaque', expiresAt: 123 });

    const blob = await encrypt(plaintext, key);

    expect(blob.v).toBe(1);
    expect(typeof blob.iv).toBe('string');
    expect(typeof blob.ct).toBe('string');
    // The envelope must not leak the plaintext.
    expect(blob.ct).not.toContain('opaque');

    const round = await decrypt(blob, key);
    expect(round).toBe(plaintext);
  });

  it('uses a fresh random IV per call (ciphertext differs for the same input)', async () => {
    const key = await deriveKey(SEED);
    const a = await encrypt('same', key);
    const b = await encrypt('same', key);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
    expect(await decrypt(a, key)).toBe('same');
    expect(await decrypt(b, key)).toBe('same');
  });

  it('fails to decrypt with a key derived from a different seed', async () => {
    const blob = await encryptWithSeed('secret', SEED);
    await expect(decryptWithSeed(blob, 'a-totally-different-seed')).rejects.toBeDefined();
  });

  it('fails to decrypt a tampered ciphertext (GCM auth tag)', async () => {
    const key = await deriveKey(SEED);
    const blob: EncryptedBlob = await encrypt('secret', key);
    // Flip the FIRST base64url char of the ciphertext. (Flipping the last char
    // can be a no-op: in a trailing 1-byte group its low 4 bits are unused
    // padding, so the decoded bytes — and thus the GCM input — stay identical.
    // The first char maps to bits of byte 0, so changing it always corrupts the
    // ciphertext and the GCM auth tag must reject it.)
    const tampered: EncryptedBlob = {
      ...blob,
      ct: `${blob.ct[0] === 'A' ? 'B' : 'A'}${blob.ct.slice(1)}`,
    };
    await expect(decrypt(tampered, key)).rejects.toBeDefined();
  });
});
