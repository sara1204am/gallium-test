---
name: webauthn
description: @simplewebauthn/server + browser v11 for passkeys. Use when adding a passkey registration flow, a passkey login flow, attestation verification, or MFA combining a password + passkey. The project pairs webauthn with jose JWT (see authjs-jose skill) to issue the session cookie.
license: MIT
metadata:
  author: simplewebauthn
  version: "11.0"
---

# WebAuthn (passkeys)

The project uses `@simplewebauthn/{server,browser,types}@11.0` for passkey auth. Works with platform authenticators (Touch ID, Windows Hello) and roaming authenticators (YubiKey).

## When to Use

- Add a passkey registration option to the user settings.
- Replace (or supplement) password login with passkey.
- Combine passkey + password (MFA) for staff.
- Audit an existing flow for downgrade attacks.

## Registration Flow

```ts
// apps/web/src/app/api/webauthn/register/options/route.ts
import { generateRegistrationOptions } from '@simplewebauthn/server'
import { rpName, rpID } from '@/server/auth/webauthn-config'

export const POST = withStaffAuth(async (req, { user }) => {
  const existing = await db.passkey.findMany({ where: { userId: user.id } })
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: user.id,
    userName: user.email,
    excludeCredentials: existing.map((p) => ({ id: p.credentialId })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  })
  await db.webauthnChallenge.create({ data: { userId: user.id, challenge: options.challenge, kind: 'register' } })
  return Response.json(options)
})
```

Verify in the next step:

```ts
import { verifyRegistrationResponse } from '@simplewebauthn/server'

export const POST = withStaffAuth(async (req, { user }) => {
  const body = await req.json()
  const stored = await db.webauthnChallenge.findFirst({ where: { userId: user.id, kind: 'register' }, orderBy: { createdAt: 'desc' } })
  if (!stored) return new Response('No challenge', { status: 400 })

  const verification = await verifyRegistrationResponse({
    response: body,
    expectedChallenge: stored.challenge,
    expectedOrigin: 'https://app.example.com',
    expectedRPID: rpID,
  })
  if (!verification.verified || !verification.registrationInfo) return new Response('Failed', { status: 400 })

  const { credential, credentialDeviceType } = verification.registrationInfo
  await db.passkey.create({
    data: {
      userId: user.id,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey),
      counter: credential.counter,
      deviceType: credentialDeviceType,
    },
  })
  await db.webauthnChallenge.delete({ where: { id: stored.id } })
  return Response.json({ ok: true })
})
```

## Login Flow (passkey-only)

```ts
// 1) Generate options
import { generateAuthenticationOptions } from '@simplewebauthn/server'
const options = await generateAuthenticationOptions({ rpID, userVerification: 'preferred' })
await db.webauthnChallenge.create({ data: { challenge: options.challenge, kind: 'login', anonymousToken: 'anon' } })
return Response.json(options)

// 2) Verify
import { verifyAuthenticationResponse } from '@simplewebauthn/server'
const verification = await verifyAuthenticationResponse({
  response: body,
  expectedChallenge: stored.challenge,
  expectedOrigin: 'https://app.example.com',
  expectedRPID: rpID,
  authenticator: stored.passkey ? { credentialPublicKey: stored.passkey.publicKey, credentialID: stored.passkey.credentialId, counter: stored.passkey.counter } : undefined,
})
if (!verification.verified) return new Response('Failed', { status: 400 })

// Update counter (replay protection)
await db.passkey.update({ where: { id: stored.passkey.id }, data: { counter: verification.authenticationInfo.newCounter } })

// Issue JWT
const token = await signStaffJwt({ userId: stored.passkey.userId, role: 'staff' })
cookies().set('staff_token', token, { httpOnly: true, sameSite: 'lax', secure: true })
```

## Browser Side

```ts
import { startRegistration, startAuthentication } from '@simplewebauthn/browser'

const options = await fetch('/api/webauthn/register/options', { method: 'POST' }).then((r) => r.json())
const att = await startRegistration({ optionsJSON: options })
await fetch('/api/webauthn/register/verify', { method: 'POST', body: JSON.stringify(att) })
```

## Configuration

```ts
// apps/web/src/server/auth/webauthn-config.ts
export const rpName = 'Gallium'
export const rpID = 'app.example.com' // NO protocol, NO port
export const expectedOrigin = 'https://app.example.com'
```

`rpID` must match the domain. `expectedOrigin` must match the full URL.

## Anti-Patterns

1. **`expectedOrigin` wildcard** — pin it. Otherwise a phishing site on a subdomain can pass.
2. **Storing the public key as a base64 string** — store as `Buffer`/`bytea` to preserve bytes.
3. **Skipping counter update** — replay attack window opens.
4. **Reusing challenges** — always one-shot; delete after verify.
5. **Passkey-only for staff without a recovery** — add a recovery code (one-time) and require the staff to enroll multiple devices.

## Reference

- https://simplewebauthn.dev
- https://www.w3.org/TR/webauthn-2/
- Project: `apps/web/src/server/auth/webauthn/`, `apps/web/src/app/api/webauthn/`
