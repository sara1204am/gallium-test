'use client';

import { CatalogEditor } from '@/components/form-engine/catalogs/CatalogEditor';
import { useProjectOverview } from '@/components/form-engine/hooks/useFormEngine';

/** Fallback used only until the project bootstrap query resolves. */
const FALLBACK_LANGUAGES = ['en'];

export function CatalogsClient() {
  const { data } = useProjectOverview();
  const projectLanguages = data?.project.languages ?? FALLBACK_LANGUAGES;
  return <CatalogEditor projectLanguages={projectLanguages} />;
}
