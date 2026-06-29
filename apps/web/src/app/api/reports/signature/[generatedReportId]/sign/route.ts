import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { signReport } from '@/server/reports/signature/sign-report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z
  .object({
    imageDataUrl: z.string().startsWith('data:image/'),
    area: z.object({
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
      page: z.number().int().min(1),
    }),
    mode: z.enum(['draw', 'type']),
    signerName: z.string().min(1).max(200),
    // Signer role / "cargo" — optional, entered in the sign modal.
    signerRole: z.string().max(120).optional(),
  })
  .strict();

export const POST = withAuth<{ generatedReportId: string }>(async ({ req, params, claims }) => {
  const { generatedReportId } = await params;
  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch {
    return error(400, 'invalid_body');
  }
  try {
    const res = await signReport({
      generatedReportId,
      userId: claims.sub,
      imageDataUrl: body.imageDataUrl,
      area: body.area,
      signerName: body.signerName,
      signerRole: body.signerRole,
    });
    return json(res);
  } catch (e) {
    const code = e instanceof Error ? e.message : 'sign_failed';
    if (code === 'forbidden') return error(403, 'forbidden');
    if (code === 'report_not_found') return error(404, 'report_not_found');
    return error(500, 'sign_failed', code);
  }
}, { csrf: true });
