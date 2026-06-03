'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { SelectButton } from 'primereact/selectbutton';

import { OfficeTreeClient } from './office-tree-client';

// The list/DataBrowser view was removed in the offices refactor (DESIGN §12 P1).
// Tree is the primary view; Map (spec §8) is loaded lazily and client-only,
// because Leaflet touches `window`/`document` and must not be server-rendered.
const OfficeMapClient = dynamic(
  () => import('./office-map-client').then((m) => ({ default: m.OfficeMapClient })),
  {
    ssr: false,
    loading: () => (
      <div style={styles.mapLoading}>
        <i className="pi pi-map" style={{ fontSize: 32, color: '#94a3b8' }} />
      </div>
    ),
  },
);

type View = 'tree' | 'map';

export function OfficePageClient() {
  const t = useTranslations('dashboardPages.offices');
  const [view, setView] = useState<View>('tree');

  const options = [
    { value: 'tree' as const, label: t('viewTree'), icon: 'pi pi-sitemap' },
    { value: 'map' as const, label: t('viewMap'), icon: 'pi pi-map' },
  ];

  return (
    <div style={styles.container}>
      <div style={styles.toolbar}>
        <SelectButton
          value={view}
          options={options}
          onChange={(e) => {
            if (e.value) setView(e.value as View);
          }}
          allowEmpty={false}
          optionLabel="label"
          optionValue="value"
          itemTemplate={(opt: { label: string; icon: string }) => (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <i className={opt.icon} />
              {opt.label}
            </span>
          )}
        />
      </div>

      <div style={styles.view}>
        {view === 'tree' ? <OfficeTreeClient /> : <OfficeMapClient />}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    paddingBottom: 20,
  },
  toolbar: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexShrink: 0,
  },
  view: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  mapLoading: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    background: '#f8f9fa',
  },
};
