import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { writeAudit } from '@/server/http/audit';
import { generateCodes } from '@/server/services/passkey-recovery.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ ctx, claims }) => {
  const result = await generateCodes(ctx, claims.sub);

  await writeAudit(ctx, {
    logType: 'passkey.recovery_codes.generate',
    userId: claims.sub,
    ip: ctx.ip,
    resultCount: result.codes.length,
  });

  return json({
    codes: result.codes,
    generatedAt: result.generatedAt.toISOString(),
    // The UI must surface these once; we never return them again.
  });
});
