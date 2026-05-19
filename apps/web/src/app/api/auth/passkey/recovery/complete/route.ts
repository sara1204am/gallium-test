import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, UnauthorizedError, ValidationError } from '@/server/http/errors';
import { checkRecoveryIpRate } from '@/server/auth/rate-limit';
import { accessCookie, csrfCookie, refreshCookie } from '@/server/auth/cookies';
import { recoveryCompleteSchema } from '@/server/http/schemas/passkey';
import { completeRecovery } from '@/server/services/passkey-recovery.service';
import { writeAudit } from '@/server/http/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = recoveryCompleteSchema.parse(raw);

    await checkRecoveryIpRate(ctx.ip);

    try {
      const result = await completeRecovery(ctx, input);
      const res = json({
        user: result.user,
        revokedPasskeyCount: result.revokedPasskeyCount,
      });
      res.cookies.set(accessCookie(result.tokens.access));
      res.cookies.set(refreshCookie(result.tokens.refresh));
      res.cookies.set(csrfCookie(result.tokens.csrf));

      await writeAudit(ctx, {
        logType: 'passkey.recovery.complete.success',
        userId: result.user.id,
        ip: ctx.ip,
        resultCount: result.revokedPasskeyCount,
      });
      return res;
    } catch (e) {
      if (e instanceof UnauthorizedError || e instanceof HttpError) {
        await writeAudit(ctx, {
          logType: 'passkey.recovery.complete.failure',
          userId: 'anonymous',
          ip: ctx.ip,
          searchCriteria: { code: (e as HttpError).code },
        });
      }
      throw e;
    }
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'passkey/recovery/complete: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
