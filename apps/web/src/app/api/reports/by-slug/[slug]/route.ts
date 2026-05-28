import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ params }) => {
  const { slug } = await params as { slug: string };

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    select: { id: true, name: true, parameters: true },
  });
  if (!template) throw new NotFoundError('template_not_found');

  return json({ templateId: template.id, name: template.name, parameters: template.parameters });
}, { csrf: false });
