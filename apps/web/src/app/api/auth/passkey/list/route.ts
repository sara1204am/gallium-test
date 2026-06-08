import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getPasskeyOverview } from '@/server/services/passkey.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  const { passkeys, hasRecoveryCodes } = await getPasskeyOverview(ctx, claims.sub);
  // Truncate the credential id for the UI — it's a 200+ char base64url
  // string and isn't useful to display in full.
  return json({
    hasRecoveryCodes,
    passkeys: passkeys.map((p) => ({
      id: p.id,
      idPreview: `${p.id.slice(0, 8)}…${p.id.slice(-4)}`,
      nickname: p.nickname,
      deviceType: p.credentialDeviceType,
      backedUp: p.credentialBackedUp,
      createdAt: p.createdAt.toISOString(),
      lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
      transports: p.transports,
    })),
  });
});
