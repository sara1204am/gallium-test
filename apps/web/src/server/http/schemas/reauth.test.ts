import { describe, expect, it } from 'vitest';
import { reauthSchema } from './reauth';

describe('reauthSchema', () => {
  it('accepts a password attempt', () => {
    const r = reauthSchema.safeParse({ method: 'password', password: 'hunter2' });
    expect(r.success).toBe(true);
  });

  it('accepts a passkey attempt with an opaque response', () => {
    const r = reauthSchema.safeParse({ method: 'passkey', response: { id: 'abc', foo: 1 } });
    expect(r.success).toBe(true);
  });

  it('rejects an unknown method', () => {
    expect(reauthSchema.safeParse({ method: 'totp', code: '123456' }).success).toBe(false);
  });

  it('rejects a password attempt carrying extra fields (.strict)', () => {
    const r = reauthSchema.safeParse({ method: 'password', password: 'x', evil: true });
    expect(r.success).toBe(false);
  });

  it('rejects an empty password', () => {
    expect(reauthSchema.safeParse({ method: 'password', password: '' }).success).toBe(false);
  });

  it('rejects a missing discriminator', () => {
    expect(reauthSchema.safeParse({ password: 'x' }).success).toBe(false);
  });
});
