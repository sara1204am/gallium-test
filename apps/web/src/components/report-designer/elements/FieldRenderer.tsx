'use client';

// Report Designer — Data field element renderer (RD-2).
//
// Renders a `ReportFieldElement` (`type: 'field'`) — a single bound
// column/variable value, typically placed in the `detail` band. Resolves the
// `DataBinding` against the render data and formats with the element's
// `format` hint (or the column's default).

import { useTranslations } from 'next-intl';

import { isVariableBinding } from '@ga10/shared';

import type { FieldRendererProps } from './types';
import { elementStyleToCss } from './style';
import {
  columnMetaFor,
  defaultFormatForDataType,
  describeBinding,
  formatValue,
  isFormatHint,
  resolveBindingValue,
} from './format';

export function FieldRenderer({
  element,
  data,
  mode = 'design',
}: FieldRendererProps): React.JSX.Element {
  const t = useTranslations('reportDesigner.elements');

  const raw = resolveBindingValue(element.binding, data);

  // Pick a formatter: explicit element hint > column-type default > text.
  const meta = columnMetaFor(element.binding, data);
  const hint = isFormatHint(element.format)
    ? element.format
    : meta
      ? defaultFormatForDataType(meta.dataType)
      : undefined;

  const hasValue = raw !== undefined && raw !== null;
  const display = hasValue ? formatValue(raw, hint) : '';

  const showPlaceholder = !hasValue && mode === 'design';
  const bindingDesc = describeBinding(element.binding);

  return (
    <div
      data-testid="rd-field"
      data-element-type="field"
      data-binding-kind={isVariableBinding(element.binding) ? 'variable' : 'column'}
      className="ga10-rd-field flex h-full w-full items-center overflow-hidden text-sm"
      style={elementStyleToCss(element.style)}
      title={bindingDesc}
    >
      {showPlaceholder ? (
        <span className="truncate rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs text-blue-700">
          {bindingDesc || t('field_unbound')}
        </span>
      ) : (
        <span className="truncate">{display}</span>
      )}
    </div>
  );
}
