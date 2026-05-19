'use client';

import { ServiceEditor } from '@/components/form-engine/services/ServiceEditor';
import { useProjectOverview } from '@/components/form-engine/hooks/useFormEngine';

/** Fallback used only until the project bootstrap query resolves. */
const FALLBACK_LANGUAGES = ['en'];

export function ServicesClient() {
  const { data } = useProjectOverview();
  const projectLanguages = data?.project.languages ?? FALLBACK_LANGUAGES;
  return <ServiceEditor projectLanguages={projectLanguages} />;
}
