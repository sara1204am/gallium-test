'use client';

// Report Designer — Label / Text element renderer (RD-2).
//
// Renders a `LabelElement` (`type: 'label' | 'text'`). Static — carries no
// `DataBinding` — but supports `{{column}}` interpolation against the current
// `detail`-band row. The `text` value may be an i18n key OR literal text with
// `{{token}}` placeholders.

import { useTranslations } from 'next-intl';

import type { LabelRendererProps } from './types';
import { elementStyleToCss } from './style';
import { interpolateTokens } from './format';

/**
 * Resolve a label's display text: if `text` looks like an i18n key (dotted,
 * no spaces, no `{{}}`) translate it; otherwise treat it as literal text and
 * interpolate `{{column}}` tokens against the detail row.
 */
function looksLikeI18nKey(text: string): boolean {
  return /^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(text) && !text.includes('{{');
}

export function LabelRenderer({
  element,
  data,
  mode = 'design',
}: LabelRendererProps): React.JSX.Element {
  // The label's own text may be a translation key — translate via the root
  // namespace so any `module.key` resolves.
  const t = useTranslations();
  const tDesigner = useTranslations('reportDesigner.elements');

  let display: string;
  if (looksLikeI18nKey(element.text)) {
    // next-intl throws on a missing key; fall back to the raw key string.
    display = safeTranslate(t, element.text);
  } else {
    display = interpolateTokens(element.text, data.detailRow);
  }

  const isEmpty = display.trim() === '';

  return (
    <div
      data-testid="rd-label"
      data-element-type={element.type}
      className="ga10-rd-label h-full w-full overflow-hidden whitespace-pre-wrap break-words text-sm leading-snug"
      style={elementStyleToCss(element.style)}
    >
      {isEmpty && mode === 'design' ? (
        <span className="text-gray-400 italic">
          {tDesigner('label_placeholder')}
        </span>
      ) : (
        display
      )}
    </div>
  );
}

/** Translate a key, returning the key itself if next-intl cannot resolve it. */
function safeTranslate(
  t: ReturnType<typeof useTranslations>,
  key: string,
): string {
  if (!key) return '';
  try {
    return typeof t.has === 'function' && t.has(key) ? t(key) : key;
  } catch {
    return key;
  }
}
