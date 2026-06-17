import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { TooManyRequestsError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { generatePublicReport } from '@/server/services/report-generate-public.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  templateId: z.string().uuid(),
  params: z.record(z.unknown()).default({}),
  // Optional captcha token. Only required (and verified) when the template's
  // publicConfig.requireCaptcha is true — enforced in the service after the
  // template is loaded so we know the per-template policy.
  captchaToken: z.string().optional(),
}).strict();

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  );
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
      throw e;
    }

    const { buffer, hash, slug } = await generatePublicReport({
      templateId: body.templateId,
      params: body.params,
      captchaToken: body.captchaToken,
      ip,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${slug}.pdf"`,
        'X-Report-Hash': hash,
      },
    });
  } catch (e) {
    if (e instanceof TooManyRequestsError) {
      return NextResponse.json({ error: { code: 'too_many_requests' } }, { status: 429 });
    }
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
