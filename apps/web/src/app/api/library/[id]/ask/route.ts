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

    if (result.error) {
      return json({ error: result.error, citations: result.citations });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          const citationsEvent = `event: citations\ndata: ${JSON.stringify(result.citations)}\n\n`;
          controller.enqueue(encoder.encode(citationsEvent));

          if (result.stream) {
            for await (const chunk of result.stream) {
              const chunkEvent = `event: chunk\ndata: ${JSON.stringify({ text: chunk })}\n\n`;
              controller.enqueue(encoder.encode(chunkEvent));
            }
          }

          controller.enqueue(encoder.encode('event: done\ndata: {}\n\n'));
        } catch (err) {
          ctx.logger.error({ err }, 'library-ask SSE stream error');
          controller.enqueue(encoder.encode(`event: error\ndata: ${JSON.stringify({ message: 'Stream failed' })}\n\n`));
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream as unknown as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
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
