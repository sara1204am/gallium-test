import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { semanticSearchSchema } from '@/server/http/schemas/search';
import { globalSemanticSearch } from '@/server/services/search.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = semanticSearchSchema.parse(raw);

  try {
    const result = await globalSemanticSearch(ctx, claims.roles, input);
    return json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'internal';
    const isUpstream = /openai|anthropic|embedding|api key/i.test(message);
    ctx.logger.error({ err: e }, 'POST /api/search: unexpected error');
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }
});
