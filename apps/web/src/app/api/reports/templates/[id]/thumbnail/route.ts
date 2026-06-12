import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { prisma } from '@/server/prisma';
import { thumbElements } from '@/server/reports/thumb-elements';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Slim page-0 elements for the templates-list thumbnail, fetched lazily per row
// so the list page renders without loading every template's full canvasJson.
export const GET = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  const tpl = await prisma.reportTemplate.findFirst({
    // Own templates or any published one (mirrors generation access).
    where: { id, softDelete: false, OR: [{ ownerId: claims.sub }, { isPublished: true }] },
    select: { canvasJson: true },
  });
  if (!tpl) return error(404, 'not_found');
  return json({ elements: thumbElements(tpl.canvasJson) });
}, { csrf: false });
