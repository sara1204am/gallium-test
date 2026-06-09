import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getFaqs } from '@/server/services/portal-help.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  categoryCt: z.string().max(50).optional(),
});

export const GET = withPortalAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const q = querySchema.parse({
    categoryCt: searchParams.get('categoryCt') ?? undefined,
  });
  const faqs = await getFaqs(ctx, q);
  return json({ faqs });
}, { csrf: false });
