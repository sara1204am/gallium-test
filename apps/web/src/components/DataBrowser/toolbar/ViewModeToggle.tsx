'use client';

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
  return (
    <div className={cl.toggleGroup}>
      {(['table', 'card', 'kanban'] as ViewMode[]).filter((m) => viewModes.includes(m) || (m === 'kanban' && kanbanGroupBy)).map((m, i, arr) => {
        const icons: Record<string, string> = { table: 'pi-list', card: 'pi-th-large', kanban: 'pi-server' };
        return (
          <button key={m} type="button" title={m} onClick={() => setViewMode(m)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px 9px', border: 'none', borderRight: i < arr.length - 1 ? '1px solid var(--color-border)' : 'none', background: viewMode === m ? 'var(--color-primary)' : 'var(--color-surface)', cursor: 'pointer', color: viewMode === m ? 'var(--color-primary-fg)' : 'var(--color-muted)' }}>
            <span className={`pi ${icons[m]}`} style={{ fontSize: 12 }} />
          </button>
        );
      })}
    </div>
  );
}
