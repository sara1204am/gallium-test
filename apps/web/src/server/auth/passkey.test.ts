// Unit tests for the WebAuthn wrappers. `@simplewebauthn/server` is mocked at
// the boundary so we assert option shaping (rpID/origin/excludeCredentials/
// credential decode) without running the real crypto. The base64url +
// transport helpers are pure and tested directly.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { genReg, genAuth, verReg, verAuth } = vi.hoisted(() => ({
  genReg: vi.fn(),
  genAuth: vi.fn(),
  verReg: vi.fn(),
  verAuth: vi.fn(),
}));

vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: genReg,
  generateAuthenticationOptions: genAuth,
  verifyRegistrationResponse: verReg,
  verifyAuthenticationResponse: verAuth,
}));

vi.mock('../env', () => ({
  env: {
    WEBAUTHN_RP_ID: 'localhost',
    WEBAUTHN_RP_NAME: 'Gallium',
    WEBAUTHN_ORIGIN: 'http://localhost:3000',
  },
}));

import {
  startRegistration,
  finishRegistration,
  startAuthentication,
  finishAuthentication,
  bytesToB64url,
  b64urlToBytes,
  serializeTransports,
  parseTransports,
} from './passkey';

beforeEach(() => {
  genReg.mockReset().mockResolvedValue({ challenge: 'reg-challenge' });
  genAuth.mockReset().mockResolvedValue({ challenge: 'auth-challenge' });
  verReg.mockReset().mockResolvedValue({ verified: true });
  verAuth.mockReset().mockResolvedValue({ verified: true });
});

describe('startRegistration', () => {
  it('passes RP config, encodes userID and maps excludeCredentials', async () => {
    await startRegistration({
      userId: 'user-1',
      email: 'a@b.com',
      displayName: 'Ana',
      existing: [{ id: 'cred-1', transports: ['internal'] }],
    });
    const arg = genReg.mock.calls[0]![0];
    expect(arg.rpName).toBe('Gallium');
    expect(arg.rpID).toBe('localhost');
    expect(arg.userName).toBe('a@b.com');
    expect(arg.userDisplayName).toBe('Ana');
    expect(new TextDecoder().decode(arg.userID)).toBe('user-1');
    expect(arg.excludeCredentials).toEqual([{ id: 'cred-1', transports: ['internal'] }]);
    expect(arg.attestationType).toBe('none');
  });
});

describe('finishRegistration', () => {
  it('verifies against the expected challenge/origin/RPID', async () => {
    const res = await finishRegistration({
      response: { id: 'x' } as never,
      expectedChallenge: 'chal',
    });
    expect(res).toEqual({ verified: true });
    expect(verReg.mock.calls[0]![0]).toMatchObject({
      expectedChallenge: 'chal',
      expectedOrigin: 'http://localhost:3000',
      expectedRPID: 'localhost',
      requireUserVerification: false,
    });
  });
});

describe('startAuthentication', () => {
  it('maps the allow-list into allowCredentials', async () => {
    await startAuthentication([{ id: 'cred-1', transports: ['usb'] }]);
    const arg = genAuth.mock.calls[0]![0];
    expect(arg.rpID).toBe('localhost');
    expect(arg.allowCredentials).toEqual([{ id: 'cred-1', transports: ['usb'] }]);
  });
});

describe('finishAuthentication', () => {
  it('decodes the stored public key from base64url before verifying', async () => {
    const publicKeyB64 = bytesToB64url(new Uint8Array([1, 2, 3, 4]));
    await finishAuthentication({
      response: { id: 'x' } as never,
      expectedChallenge: 'chal',
      credential: { id: 'cred-1', publicKeyB64, counter: 7, transports: ['internal'] },
    });
    const arg = verAuth.mock.calls[0]![0];
    expect(arg.credential.id).toBe('cred-1');
    expect(arg.credential.counter).toBe(7);
    expect(Array.from(arg.credential.publicKey as Uint8Array)).toEqual([1, 2, 3, 4]);
    expect(arg.expectedRPID).toBe('localhost');
  });
});

describe('base64url helpers', () => {
  it('round-trips bytes ↔ base64url', () => {
    const bytes = new Uint8Array([0, 255, 16, 200, 7]);
    expect(Array.from(b64urlToBytes(bytesToB64url(bytes)))).toEqual([0, 255, 16, 200, 7]);
  });

  it('produces url-safe output (no +, /, =)', () => {
    const b64 = bytesToB64url(new Uint8Array([251, 255, 191, 254]));
    expect(b64).not.toMatch(/[+/=]/);
  });
});

describe('transport serialization', () => {
  it('serializes a non-empty list to JSON', () => {
    expect(serializeTransports(['internal', 'hybrid'])).toBe('["internal","hybrid"]');
  });
  it('returns null for undefined or empty list', () => {
    expect(serializeTransports(undefined)).toBeNull();
    expect(serializeTransports([])).toBeNull();
  });
  it('parses a JSON array back into a transport list', () => {
    expect(parseTransports('["usb","nfc"]')).toEqual(['usb', 'nfc']);
  });
  it('returns undefined for null, malformed JSON, or non-array JSON', () => {
    expect(parseTransports(null)).toBeUndefined();
    expect(parseTransports('not json')).toBeUndefined();
    expect(parseTransports('{"a":1}')).toBeUndefined();
  });
});
