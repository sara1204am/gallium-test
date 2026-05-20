'use client';

// Report Designer — KPI / metric card element renderer (RD-2).
//
// Renders a `KpiElement` (`type: 'kpi'`) — a single number (usually from a
// `variable`) with a caption. The metric value resolves through the
// `DataBinding`: a variable binding reads the resolved variable table; a
// column binding reads the first sampled row.

import { useTranslations } from 'next-intl';

import { isVariableBinding } from '@ga10/shared';

import type { KpiRendererProps } from './types';
import { elementStyleToCss } from './style';
import {
  columnMetaFor,
  defaultFormatForDataType,
  describeBinding,
  formatValue,
  isFormatHint,
  resolveBindingValue,
} from './format';

export function KpiRenderer({
  element,
  data,
  mode = 'design',
}: KpiRendererProps): React.JSX.Element {
  const t = useTranslations();
  const tDesigner = useTranslations('reportDesigner.elements');

  const raw = resolveBindingValue(element.binding, data);
  const meta = columnMetaFor(element.binding, data);
  const hint = isFormatHint(element.format)
    ? element.format
    : meta
      ? defaultFormatForDataType(meta.dataType)
      : 'number';

  const hasValue = raw !== undefined && raw !== null;
  const display = hasValue ? formatValue(raw, hint) : '—';

  const caption = element.label
    ? safeTranslate(t, element.label)
    : tDesigner('kpi_default_label');

  const showPlaceholder = !hasValue && mode === 'design';

  return (
    <div
      data-testid="rd-kpi"
      data-element-type="kpi"
      data-binding-kind={
        isVariableBinding(element.binding) ? 'variable' : 'column'
      }
      className="ga10-rd-kpi flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white px-3 py-2 text-center"
      style={elementStyleToCss(element.style)}
    >
      <div
        className="truncate text-2xl font-bold leading-tight text-gray-900"
        data-testid="rd-kpi-value"
      >
        {showPlaceholder ? (
          <span className="font-mono text-base text-blue-700">
            {describeBinding(element.binding) || tDesigner('field_unbound')}
          </span>
        ) : (
          display
        )}
      </div>
      <div className="mt-0.5 truncate text-xs font-medium uppercase tracking-wide text-gray-500">
        {caption}
      </div>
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
