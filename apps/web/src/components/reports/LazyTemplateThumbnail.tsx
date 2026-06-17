'use client';

// Lazily loads a template's list thumbnail (slim page-0 elements) from
// /api/reports/templates/[id]/thumbnail, so the templates list page renders
// instantly without loading every template's full canvasJson. react-query
// caches per template id, so sorting/filtering/paginating the list never
// refetches a thumbnail that's already loaded.
import { useQuery } from '@tanstack/react-query';
import { LayoutThumbnail } from '@/components/reports/designer/presets/LayoutThumbnail';
import type { CanvasElement } from '@ga10/shared';

async function fetchThumb(id: string): Promise<CanvasElement[]> {
  const res = await fetch(`/api/reports/templates/${id}/thumbnail`, { credentials: 'include' });
  if (!res.ok) return [];
  const data = (await res.json()) as { elements?: CanvasElement[] };
  return data.elements ?? [];
}

export function LazyTemplateThumbnail({ templateId, width = 30 }: { templateId: string; width?: number }) {
  const { data } = useQuery({
    queryKey: ['template-thumbnail', templateId],
    queryFn: () => fetchThumb(templateId),
    staleTime: 5 * 60 * 1000,
  });
  // While loading, LayoutThumbnail renders an empty framed box — a fine placeholder.
  return <LayoutThumbnail elements={data ?? []} width={width} />;
}
