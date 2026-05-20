'use client';

// Form Engine editor — column impact warning dialog.
//
// GA10 TASK 3. A thin PrimeReact `ConfirmDialog` wrapper used by
// `TableColumnsPanel` when a column type change or a delete would
// affect leaf fields currently bound via `LeafField.linkedColumnKey`.
// Re-used for both intents (parametrised by `intent`).

import { Button } from 'primereact/button';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { useTranslations } from 'next-intl';
import type { AffectedField } from '../hooks/useTableColumns';

export type ColumnWarningIntent = 'type-change' | 'delete';

interface ColumnTypeChangeWarningProps {
  /** When true the dialog is mounted and visible. */
  visible: boolean;
  /** Which use-case is being confirmed — drives header + body text. */
  intent: ColumnWarningIntent;
  /** Fields currently bound to the column (denormalised). */
  affectedFields: AffectedField[];
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal warning shown before a destructive column action (type change or
 * delete) when one or more leaf fields are bound to the column. The
 * caller owns the visibility flag and the confirm/cancel handlers so the
 * dialog stays declarative.
 */
export function ColumnTypeChangeWarning({
  visible,
  intent,
  affectedFields,
  onConfirm,
  onCancel,
}: ColumnTypeChangeWarningProps) {
  const t = useTranslations('formEngine.editor.columns');

  const titleKey =
    intent === 'type-change' ? 'warning.typeChangeTitle' : 'warning.deleteTitle';
  const messageKey =
    intent === 'type-change'
      ? 'warning.typeChangeMessage'
      : 'warning.deleteMessage';

  return (
    <ConfirmDialog
      visible={visible}
      onHide={onCancel}
      icon="pi pi-exclamation-triangle"
      header={t(titleKey)}
      message={
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm">{t(messageKey)}</p>
          <p className="m-0 text-xs font-medium uppercase tracking-wide opacity-70">
            {t('warning.affectedFields')}
          </p>
          <ul className="m-0 ps-4 text-sm">
            {affectedFields.map((f) => (
              <li key={f.key}>{f.label || f.key}</li>
            ))}
          </ul>
        </div>
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            label={t('cancel')}
            severity="secondary"
            onClick={onCancel}
          />
          <Button
            type="button"
            label={t('confirm')}
            severity={intent === 'delete' ? 'danger' : 'warning'}
            onClick={onConfirm}
          />
        </div>
      }
    />
  );
}
