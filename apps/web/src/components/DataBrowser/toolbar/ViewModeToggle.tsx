'use client';

import { useTranslations } from 'next-intl';
import type { ViewMode } from '../types';
import { cl } from '../styles';

// ─── Segmented view-mode toggle (table / card / kanban) ────────────────────────

interface ViewModeToggleProps {
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  viewModes: ViewMode[];
  kanbanGroupBy?: string;
}

export function ViewModeToggle({ viewMode, setViewMode, viewModes, kanbanGroupBy }: ViewModeToggleProps) {
  const t = useTranslations('dataBrowser');
  const labels: Record<ViewMode, string> = { table: t('viewMode.table'), card: t('viewMode.card'), kanban: t('viewKanban') };
  return (
    <div className={cl.toggleGroup}>
      {(['table', 'card', 'kanban'] as ViewMode[]).filter((m) => viewModes.includes(m) || (m === 'kanban' && kanbanGroupBy)).map((m) => {
        const icons: Record<string, string> = { table: 'pi-table', card: 'pi-th-large', kanban: 'pi-objects-column' };
        return (
          <button key={m} type="button" title={labels[m]} aria-label={labels[m]} aria-pressed={viewMode === m} onClick={() => setViewMode(m)}
            className={viewMode === m ? 'active' : ''}>
            <span className={`pi ${icons[m]}`} style={{ fontSize: 14 }} />
          </button>
        );
      })}
    </div>
  );
}
