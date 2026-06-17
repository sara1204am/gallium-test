import { getMessages } from 'next-intl/server';

/**
 * Resolve the active request's next-intl message catalog (the locale next-intl
 * picked from the cookie / Accept-Language — option (c): the generator's locale)
 * for use as the report label-translation dictionary.
 *
 * Returns `undefined` when no i18n request context is available (e.g. a unit test
 * or a runtime without request scope) instead of throwing, so callers degrade
 * gracefully — `translateCanvasLabels(canvas, undefined)` is a no-op and labels
 * render as the literal authored text.
 */
export async function safeGetMessages(): Promise<Record<string, unknown> | undefined> {
  try {
    return (await getMessages()) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
