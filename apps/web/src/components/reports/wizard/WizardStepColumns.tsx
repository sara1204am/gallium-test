'use client';
// [WIZ-EPIC]
import React from 'react';
import { useTranslations } from 'next-intl';
import { ColumnManager } from './shared/ColumnManager';
import { DataPreview } from './shared/DataPreview';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepColumns({ data, onUpdate }: Props) {
  const t = useTranslations('reports.wizard.columnsStep');
  const columns = data.columns ?? [];
  const rows = data.rawData ?? [];
  const isStatic = data.dsType === 'static';

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('heading')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          {t('description')}
        </p>
      </div>

      <ColumnManager
        columns={columns}
        onChange={(cols) => onUpdate({ columns: cols })}
        sampleData={rows}
        showDelete={isStatic}
      />

      {rows.length > 0 && columns.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[var(--color-muted)] mb-2">{t('previewLabel')}</p>
          <DataPreview columns={columns} rows={rows} maxRows={5} totalRows={rows.length} />
        </div>
      )}
    </div>
  );
}
