// WebAuthn config + thin wrappers around @simplewebauthn/server v11.
// Public keys are stored as base64url strings in the DB and decoded to
// Uint8Array on verify. RP_ID must match the cookie-bearing hostname.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type VerifiedAuthenticationResponse,
  type VerifiedRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/types';
import { env } from '../env';

export interface ExistingCredentialSummary {
  id: string; // base64url
  transports: AuthenticatorTransportFuture[] | undefined;
}

export interface StoredCredentialForVerify {
  id: string; // base64url
  publicKeyB64: string; // base64url
  counter: number;
  transports?: AuthenticatorTransportFuture[];
}

export async function startRegistration(opts: {
  userId: string;
  email: string;
  displayName: string;
  existing: ExistingCredentialSummary[];
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: env.WEBAUTHN_RP_NAME,
    rpID: env.WEBAUTHN_RP_ID,
    userID: new TextEncoder().encode(opts.userId),
    userName: opts.email,
    userDisplayName: opts.displayName,
    attestationType: 'none',
    excludeCredentials: opts.existing.map((c) => ({
      id: c.id,
      transports: c.transports,
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  });
}

export async function finishRegistration(opts: {
  response: RegistrationResponseJSON;
  expectedChallenge: string;
}): Promise<VerifiedRegistrationResponse> {
  return verifyRegistrationResponse({
    response: opts.response,
    expectedChallenge: opts.expectedChallenge,
    expectedOrigin: env.WEBAUTHN_ORIGIN,
    expectedRPID: env.WEBAUTHN_RP_ID,
    requireUserVerification: false,
  });
}

export async function startAuthentication(
  allow: ExistingCredentialSummary[],
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: env.WEBAUTHN_RP_ID,
    allowCredentials: allow.map((c) => ({ id: c.id, transports: c.transports })),
    userVerification: 'preferred',
  });
}

export async function finishAuthentication(opts: {
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
  credential: StoredCredentialForVerify;
}): Promise<VerifiedAuthenticationResponse> {
  return verifyAuthenticationResponse({
    response: opts.response,
    expectedChallenge: opts.expectedChallenge,
    expectedOrigin: env.WEBAUTHN_ORIGIN,
    expectedRPID: env.WEBAUTHN_RP_ID,
    credential: {
      id: opts.credential.id,
      publicKey: b64urlToBytes(opts.credential.publicKeyB64),
      counter: opts.credential.counter,
      transports: opts.credential.transports,
    },
    requireUserVerification: false,
  });
}

export function bytesToB64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function b64urlToBytes(b64url: string): Uint8Array {
  return Uint8Array.from(Buffer.from(b64url, 'base64url'));
}

export function serializeTransports(t: AuthenticatorTransportFuture[] | undefined): string | null {
  if (!t || t.length === 0) return null;
  return JSON.stringify(t);
}

export function parseTransports(s: string | null): AuthenticatorTransportFuture[] | undefined {
  if (!s) return undefined;
  try {
    const parsed = JSON.parse(s) as unknown;
    if (Array.isArray(parsed)) return parsed as AuthenticatorTransportFuture[];
  } catch {
    /* fall through */
  }
  return undefined;
}
