'use client';

// Dashboard Builder — per-dashboard layout settings (columns / density /
// default size). Faithful port of the prototype `DashboardConfigModal`.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { SelectButton } from 'primereact/selectbutton';
import type {
  DashboardConfig,
  DashboardDensity,
  WidgetSize,
} from '@ga10/shared';
import { Modal } from '../Modal';
import { ModalHead } from '../ModalHead';

export interface DashboardConfigModalProps {
  visible: boolean;
  onHide: () => void;
  /** Current dashboard config, prefilled into the form. */
  config: DashboardConfig;
  onSave: (config: DashboardConfig) => void;
}

type ColumnOption = 1 | 2 | 3 | 4;
const COLUMN_OPTIONS: ColumnOption[] = [1, 2, 3, 4];
const SIZE_OPTIONS: WidgetSize[] = ['S', 'M', 'L', 'FULL'];

export function DashboardConfigModal({
  visible,
  onHide,
  config,
  onSave,
}: DashboardConfigModalProps) {
  const t = useTranslations('dashboardPages.builder');
  const [cols, setCols] = useState<ColumnOption>(config.columns);
  const [density, setDensity] = useState<DashboardDensity>(config.density);
  const [defSize, setDefSize] = useState<WidgetSize>(config.defaultSize ?? 'M');

  const densityOptions = [
    { label: t('config.density.comfortable'), value: 'comfortable' as DashboardDensity },
    { label: t('config.density.compact'), value: 'compact' as DashboardDensity },
  ];

  return (
    <Modal visible={visible} onHide={onHide} width={480}>
      <ModalHead
        icon="pi-sliders-h"
        title={t('config.title')}
        sub={t('config.subtitle')}
        onClose={onHide}
      />
      <div className="modal__body">
        <div className="field">
          <label>{t('config.columns')}</label>
          <SelectButton
            value={cols}
            options={COLUMN_OPTIONS}
            allowEmpty={false}
            className="selbtn-full"
            onChange={(e) => {
              if (e.value != null) setCols(e.value as ColumnOption);
            }}
          />
          <div className="hint">{t('config.columnsHint')}</div>
        </div>
        <div className="field">
          <label>{t('config.densityLabel')}</label>
          <SelectButton
            value={density}
            allowEmpty={false}
            className="selbtn-full"
            options={densityOptions}
            onChange={(e) => {
              if (e.value) setDensity(e.value as DashboardDensity);
            }}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>{t('config.defaultSize')}</label>
          <SelectButton
            value={defSize}
            options={SIZE_OPTIONS}
            allowEmpty={false}
            className="selbtn-full"
            onChange={(e) => {
              if (e.value) setDefSize(e.value as WidgetSize);
            }}
          />
        </div>
      </div>
      <div className="modal__foot">
        <Button label={t('common.cancel')} text severity="secondary" onClick={onHide} />
        <Button
          label={t('config.apply')}
          icon="pi pi-check"
          onClick={() => onSave({ columns: cols, density, defaultSize: defSize })}
        />
      </div>
    </Modal>
  );
}
