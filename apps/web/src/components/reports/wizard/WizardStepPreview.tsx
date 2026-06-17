'use client';
// [WIZ-EPIC]
import React from 'react';
import { useTranslations } from 'next-intl';
import { DataPreview } from './shared/DataPreview';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepPreview({ data }: Props) {
  const t = useTranslations('reports.wizard.previewStep');
  const columns = data.columns ?? [];
  const rows = data.rawData ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('heading')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          {t('description')}
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.length > 0 && columns.length > 0 ? (
          <div style={{ border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8, padding: 16, background: 'var(--color-surface, #fff)' }}>
            <DataPreview columns={columns} rows={rows} maxRows={15} totalRows={rows.length} />
          </div>
        ) : (
          <div className="text-center py-12 text-[var(--color-faint)] italic text-sm border border-dashed border-[var(--color-border)] rounded-lg">
            {t('empty')}
          </div>
        )}
      </div>
    </div>
  );
}
