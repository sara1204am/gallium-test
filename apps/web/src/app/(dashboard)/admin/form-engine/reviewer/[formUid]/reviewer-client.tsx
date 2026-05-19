'use client';

import { ReviewerWalkthrough } from '@/components/form-engine/reviewer/ReviewerWalkthrough';
import { useProjectOverview } from '@/components/form-engine/hooks/useFormEngine';

/** Fallback used only until the project bootstrap query resolves. */
const FALLBACK_LANGUAGES = ['en'];

interface Props {
  formUid: string;
}

export function ReviewerClient({ formUid }: Props) {
  const { data } = useProjectOverview();
  const projectLanguages = data?.project.languages ?? FALLBACK_LANGUAGES;
  return (
    <ReviewerWalkthrough projectLanguages={projectLanguages} formUid={formUid} />
  );
}
