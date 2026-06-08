'use client';

import { Dropdown } from 'primereact/dropdown';
import { useTranslations } from 'next-intl';
import type { DuplicateStrategy } from '@ga10/shared/schemas/import-registry';

export interface StrategySelectorProps {
  value: DuplicateStrategy;
  onChange: (strategy: DuplicateStrategy) => void;
  disabled?: boolean;
}

export function StrategySelector({ value, onChange, disabled }: StrategySelectorProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const options: Array<{ label: string; value: DuplicateStrategy; description: string }> = [
    { label: t('strategy.skip'), value: 'skip', description: t('strategy.skipDesc') },
    { label: t('strategy.overwrite'), value: 'overwrite', description: t('strategy.overwriteDesc') },
    { label: t('strategy.merge'), value: 'merge', description: t('strategy.mergeDesc') },
    { label: t('strategy.error'), value: 'error', description: t('strategy.errorDesc') },
  ];
  return (
    <div className="flex flex-col gap-1" style={{ minWidth: 220 }}>
      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('strategy.label')}</label>
      <Dropdown
        value={value}
        options={options}
        optionLabel="label"
        optionValue="value"
        onChange={(e) => onChange(e.value as DuplicateStrategy)}
        disabled={disabled}
      />
      <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
        {options.find((o) => o.value === value)?.description}
      </span>
    </div>
  );
}
