'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Datasource } from '@ga10/shared';
import DatasourceEditor from './DatasourceEditor';

interface Props {
  datasources: Datasource[];
  onChange: (updated: Datasource[]) => void;
}

export default function DatasourceManager({ datasources, onChange }: Props) {
  const t = useTranslations('reports.dataBuilder');
  const [editing, setEditing] = useState<Datasource | null>(null);
  const [isNew, setIsNew] = useState(false);

  function handleSave(ds: Datasource) {
    if (isNew) {
      onChange([...datasources, ds]);
    } else {
      onChange(datasources.map((d) => (d.id === ds.id ? ds : d)));
    }
    setEditing(null);
    setIsNew(false);
  }

  function handleDelete(id: string) {
    onChange(datasources.filter((d) => d.id !== id));
  }

  function handleAddNew() {
    setIsNew(true);
    setEditing({
      id: crypto.randomUUID(),
      type: 'static',
      data: [],
    });
  }

  if (editing) {
    return (
      <DatasourceEditor
        datasource={editing}
        onSave={handleSave}
        onCancel={() => { setEditing(null); setIsNew(false); }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t('datasources')}</h3>
        <button
          type="button"
          onClick={handleAddNew}
          className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
        >
          {t('add')}
        </button>
      </div>

      {datasources.length === 0 && (
        <p className="text-muted-foreground text-xs">{t('noDatasourcesConfigured')}</p>
      )}

      <ul className="space-y-2">
        {datasources.map((ds) => (
          <li
            key={ds.id}
            className="flex items-center justify-between rounded border border-[var(--color-border)] px-3 py-2 text-sm"
          >
            <div>
              <span className="font-medium">{ds.queryKey ?? ds.url ?? t('staticFallback')}</span>
              <span className="text-muted-foreground ml-2 text-xs">[{ds.type}]</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(ds)}
                className="text-xs text-[var(--color-primary)] hover:underline"
              >
                {t('edit')}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(ds.id)}
                className="text-xs text-[var(--color-danger)] hover:underline"
              >
                {t('remove')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
