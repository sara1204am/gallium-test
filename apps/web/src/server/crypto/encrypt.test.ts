import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EncryptionKeyMissingError, decryptSecret, encryptSecret, isEncryptionConfigured } from './encrypt';

const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'; // 32 bytes

describe('encrypt/decrypt (AES-256-GCM)', () => {
  const prev = process.env.AI_API_KEY_ENCRYPTION_KEY;
  beforeAll(() => {
    process.env.AI_API_KEY_ENCRYPTION_KEY = KEY;
  });
  afterAll(() => {
    process.env.AI_API_KEY_ENCRYPTION_KEY = prev;
  });

  it('round-trips a secret', () => {
    const secret = 'sk-proj-abc123-ÅÄÖ-🔐';
    const enc = encryptSecret(secret);
    expect(enc.startsWith('gcm1.')).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc)).toBe(secret);
  });

  it('produces a fresh IV each call (different ciphertext)', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'));
  });

  it('rejects tampered ciphertext (auth tag fails)', () => {
    const enc = encryptSecret('tamper-me');
    const tampered = `${enc.slice(0, -4)}AAAA`;
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it('reports configuration state', () => {
    expect(isEncryptionConfigured()).toBe(true);
  });
});

describe('encrypt without a key', () => {
  const prev = process.env.AI_API_KEY_ENCRYPTION_KEY;
  beforeAll(() => {
    process.env.AI_API_KEY_ENCRYPTION_KEY = '';
  });
  afterAll(() => {
    process.env.AI_API_KEY_ENCRYPTION_KEY = prev;
  });

  it('throws EncryptionKeyMissingError', () => {
    expect(isEncryptionConfigured()).toBe(false);
    expect(() => encryptSecret('x')).toThrow(EncryptionKeyMissingError);
  });
});
