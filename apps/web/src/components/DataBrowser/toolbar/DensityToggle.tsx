'use client';

import { useTranslations } from 'next-intl';
import type { RowDensity } from '../types';
import { cl } from '../styles';

// ─── Segmented row-density toggle ──────────────────────────────────────────────

interface DensityToggleProps {
  density: RowDensity;
  setDensity: (d: RowDensity) => void;
}

export function DensityToggle({ density, setDensity }: DensityToggleProps) {
  const t = useTranslations('dataBrowser');
  const labels: Record<RowDensity, string> = {
    compact: t('densityLabel.compact'),
    normal: t('densityLabel.normal'),
    comfortable: t('densityLabel.comfortable'),
  };
  return (
    <div className={cl.toggleGroup}>
      {([['compact', 'pi-minus'], ['normal', 'pi-bars'], ['comfortable', 'pi-align-justify']] as [RowDensity, string][]).map(([d, icon]) => (
        <button key={d} type="button" title={labels[d]} aria-label={labels[d]} aria-pressed={density === d} onClick={() => setDensity(d)}
          className={density === d ? 'active' : ''}>
          <span className={`pi ${icon}`} style={{ fontSize: 14 }} />
        </button>
      ))}
    </div>
  );
}
