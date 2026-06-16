import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getPublishedTemplateBySlug } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ params }) => {
  const { slug } = await params as { slug: string };
  const template = await getPublishedTemplateBySlug(slug);
  return json(template);
}, { csrf: false });
