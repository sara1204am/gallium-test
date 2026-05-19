import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { checkRecoveryIpRate } from '@/server/auth/rate-limit';
import { recoveryRequestLinkSchema } from '@/server/http/schemas/passkey';
import { requestRecoveryLink } from '@/server/services/passkey-recovery.service';
import { writeAudit } from '@/server/http/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Generic response — same shape for every outcome (sent / cooldown /
// unknown_email / disabled) to prevent enumeration. The service writes the
// true outcome to the audit log for forensics.
const GENERIC_OK = { ok: true, message: 'If that email is registered, a recovery link has been sent.' } as const;

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = recoveryRequestLinkSchema.parse(raw);

    await checkRecoveryIpRate(ctx.ip);

    const userAgent = req.headers.get('user-agent') ?? undefined;
    const result = await requestRecoveryLink(ctx, { email: input.email, userAgent });

    await writeAudit(ctx, {
      logType: `passkey.recovery.request_link.${result.outcome}`,
      userId: 'anonymous',
      ip: ctx.ip,
      searchCriteria: { email: input.email },
    });

    return json(GENERIC_OK);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'passkey/recovery/request-link: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
