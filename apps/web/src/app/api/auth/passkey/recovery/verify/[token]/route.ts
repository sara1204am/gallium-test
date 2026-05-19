import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { checkRecoveryIpRate } from '@/server/auth/rate-limit';
import { verifyMagicLinkToken } from '@/server/services/passkey-recovery.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const { token } = await context.params;
    await checkRecoveryIpRate(ctx.ip);

    const result = await verifyMagicLinkToken(ctx, token);
    // Return only what the UI needs to greet the user — no role/office data.
    return json({
      email: result.email,
      firstName: result.firstName,
    });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'passkey/recovery/verify: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
