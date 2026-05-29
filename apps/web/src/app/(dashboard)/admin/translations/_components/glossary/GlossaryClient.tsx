'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Btn } from '../ui';
import { ConfirmDialog } from '../modals/ConfirmDialog';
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
  const t = useTranslations('translationManager.glossary');
  const toastRef = useTranslationsToast();
  const [entries, setEntries] = useState<GlossaryEntry[] | null>(null);
  const [editing, setEditing] = useState<GlossaryEntry | null>(null);
  const [creating, setCreating] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<GlossaryEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listGlossary();
      setEntries(res.entries);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.loadFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setLoading(false);
    }
  }, [toastRef, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteGlossaryEntry(pendingDelete.id);
      toastRef.current?.show({
        severity: 'info',
        summary: t('toast.deleted'),
        detail: pendingDelete.term,
        life: 2500,
      });
      setPendingDelete(null);
      void refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.deleteFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '20px 24px', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <header className="tm-page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ fontFamily: 'var(--tm-font)', fontSize: 22, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>
              {t('title')}
            </h1>
            <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>
              {t('subtitle')}
            </p>
          </div>
          <div className="tm-action-row" style={{ display: 'flex', gap: 8 }}>
            <Btn variant="outline" icon="sparkles" onClick={() => setBuilderOpen(true)}>
              {t('buildWithAi')}
            </Btn>
            <Btn variant="primary" icon="plus" onClick={() => setCreating(true)}>
              {t('newEntry')}
            </Btn>
          </div>
        </header>

        <GlossaryTable
          entries={entries}
          languages={languages}
          loading={loading}
          onEdit={setEditing}
          onDelete={(e) => setPendingDelete(e)}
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

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('deleteDialog.title')}
        body={pendingDelete ? t('deleteDialog.body', { term: pendingDelete.term }) : ''}
        confirmLabel={t('deleteDialog.confirm')}
        cancelLabel={t('deleteDialog.cancel')}
        variant="danger"
        busy={deleting}
        onConfirm={() => void onConfirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
