// Form Engine — map an AI request failure to a localised message.
//
// The synchronous AI routes throw a handful of well-known codes; everything
// else falls back to a generic message. Keys live under `formEngine.editor.ai`
// (see messages/_pending/ai.json).

import { ApiError } from '@/lib/api/client';

const KNOWN = new Set([
  'ai_feature_disabled',
  'ai_empty_response',
  'ai_invalid_response',
  'form_engine_forbidden',
  'catalog_not_found',
  'project_not_found',
  'invalid',
]);

/**
 * Translate an AI request error to a user-facing string.
 * `t` is a next-intl translator scoped to `formEngine.editor.ai`.
 */
export function aiErrorMessage(err: unknown, t: (key: string) => string): string {
  const code = err instanceof ApiError ? err.code : 'unknown';
  return KNOWN.has(code) ? t(`error.${code}`) : t('error.generic');
}
