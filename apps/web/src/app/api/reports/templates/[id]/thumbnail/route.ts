import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { getTemplateThumbnailElements } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Slim page-0 elements for the templates-list thumbnail, fetched lazily per row
// so the list page renders without loading every template's full canvasJson.
export const GET = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  const elements = await getTemplateThumbnailElements(id, claims.sub);
  if (elements === null) return error(404, 'not_found');
  return json({ elements });
}, { csrf: false });
