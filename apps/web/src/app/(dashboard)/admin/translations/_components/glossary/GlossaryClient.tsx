'use client';

import { useCallback, useEffect, useState } from 'react';
import { Btn } from '../ui';
import { GlossaryTable } from './GlossaryTable';
import { GlossaryEntryDialog } from './GlossaryEntryDialog';
import { GlossaryAIBuilder } from './GlossaryAIBuilder';
import {
  listGlossary,
  deleteGlossaryEntry,
  type GlossaryEntry,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

export interface GlossaryClientProps {
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
}

export function GlossaryClient({ languages }: GlossaryClientProps) {
  const toastRef = useTranslationsToast();
  const [entries, setEntries] = useState<GlossaryEntry[] | null>(null);
  const [editing, setEditing] = useState<GlossaryEntry | null>(null);
  const [creating, setCreating] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listGlossary();
      setEntries(res.entries);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Failed to load glossary',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setLoading(false);
    }
  }, [toastRef]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onDelete = async (entry: GlossaryEntry) => {
    if (!window.confirm(`Delete glossary entry "${entry.term}"?`)) return;
    try {
      await deleteGlossaryEntry(entry.id);
      toastRef.current?.show({
        severity: 'info',
        summary: 'Entry deleted',
        detail: entry.term,
        life: 2500,
      });
      void refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Delete failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    }
  };

  return (
    <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '20px 24px', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ fontFamily: 'var(--tm-font)', fontSize: 22, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>
              Glossary
            </h1>
            <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>
              Approved terminology injected into every AI translation prompt. Mandatory entries are enforced; flagged deviations appear inline in the editor.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="outline" icon="sparkles" onClick={() => setBuilderOpen(true)}>
              Build with AI
            </Btn>
            <Btn variant="primary" icon="plus" onClick={() => setCreating(true)}>
              New entry
            </Btn>
          </div>
        </header>

        <GlossaryTable
          entries={entries}
          languages={languages}
          loading={loading}
          onEdit={setEditing}
          onDelete={(e) => void onDelete(e)}
        />
      </div>

      <GlossaryEntryDialog
        open={creating || editing !== null}
        entry={editing}
        languages={languages}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={() => {
          setCreating(false);
          setEditing(null);
          void refresh();
        }}
      />

      <GlossaryAIBuilder
        open={builderOpen}
        languages={languages}
        onClose={() => setBuilderOpen(false)}
        onApplied={() => {
          setBuilderOpen(false);
          void refresh();
        }}
      />
    </div>
  );
}
