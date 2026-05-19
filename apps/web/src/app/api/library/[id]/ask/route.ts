import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { json, fromHttpError } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { libraryAskSchema } from '@/server/http/schemas/library';
import { askLibraryItem } from '@/server/services/library-ask.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryAskSchema.parse(raw);

  try {
    const result = await askLibraryItem(ctx, claims.roles, params.id, input);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError((e as ZodError).flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/library/[id]/ask');
    const message = e instanceof Error ? e.message : 'internal';
    const isUpstream = /openai|anthropic|embedding|api key/i.test(message);
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }
});
