import { describe, it, expect } from 'vitest';
import { encryptPrivateKey, decryptPrivateKey } from './crypto-util';

describe('crypto-util', () => {
  it('round-trips arbitrary binary bytes (e.g. a P12 blob)', () => {
    const data = Buffer.from([0, 1, 2, 255, 128, 64, 7, 7, 7]);
    const ct = encryptPrivateKey(data, 'pw');
    expect(decryptPrivateKey(ct, 'pw').equals(data)).toBe(true);
  });

  it('uses a fresh salt + IV per call (ciphertext differs for same input)', () => {
    const data = Buffer.from('abc');
    expect(encryptPrivateKey(data, 'pw')).not.toBe(encryptPrivateKey(data, 'pw'));
  });

  it('does not recover the plaintext with the wrong passphrase', () => {
    const data = Buffer.from('abc');
    const ct = encryptPrivateKey(data, 'pw');
    let recovered: Buffer | null;
    try {
      recovered = decryptPrivateKey(ct, 'wrong');
    } catch {
      recovered = null;
    }
    // Wrong key either throws (bad padding) or yields different bytes — never the original.
    expect(recovered === null || !recovered.equals(data)).toBe(true);
  });
});
