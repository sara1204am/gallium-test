'use client';

import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Btn, KeyPathDisplay } from '../ui';
import { EmptyState } from '../empty-states/EmptyState';
import type { GlossaryEntry } from '@/lib/api/translations';

export interface GlossaryTableProps {
  entries: GlossaryEntry[] | null;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  loading: boolean;
  onEdit: (entry: GlossaryEntry) => void;
  onDelete: (entry: GlossaryEntry) => void;
}

function TranslationChips({
  entry,
  languages,
}: {
  entry: GlossaryEntry;
  languages: GlossaryTableProps['languages'];
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {languages.map((l) => {
        const v = entry.translations[l.code];
        return (
          <span
            key={l.code}
            title={`${l.name}: ${v ?? '(not set)'}`}
            style={{
              fontSize: 11,
              padding: '2px 7px',
              borderRadius: 4,
              background: v ? '#f0f3fa' : '#fff7ed',
              color: v ? 'var(--tm-text-2)' : '#b45309',
              border: '1px solid var(--tm-border-light)',
              fontFamily: 'var(--tm-mono)',
              overflowWrap: 'anywhere',
            }}
          >
            {l.code} {v ? `· ${v}` : '· —'}
          </span>
        );
      })}
    </div>
  );
}

export function GlossaryTable({ entries, languages, loading, onEdit, onDelete }: GlossaryTableProps) {
  const t = useTranslations('translationManager.glossary');
  const empty = !loading && entries !== null && entries.length === 0;

  if (empty) {
    return <EmptyState icon="book" title={t('empty.title')} message={t('empty.message')} />;
  }

  return (
    <section
      style={{
        background: '#fff',
        border: '1px solid var(--tm-border)',
        borderRadius: 10,
        overflow: 'hidden',
      }}
    >
      {/* Desktop table */}
      <div className="tm-table-desktop tm-hscroll">
        <DataTable
          value={entries ?? []}
          loading={loading}
          emptyMessage={t('emptyTable')}
          size="small"
          stripedRows
        >
          <Column
            field="term"
            header={t('col.term')}
            style={{ minWidth: 160 }}
            body={(e: GlossaryEntry) => (
              <div style={{ fontWeight: 600, fontFamily: 'var(--tm-mono)', fontSize: 13 }}>{e.term}</div>
            )}
          />
          <Column
            field="description"
            header={t('col.description')}
            style={{ minWidth: 240 }}
            body={(e: GlossaryEntry) => (
              <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{e.description || '—'}</div>
            )}
          />
          <Column
            field="isMandatory"
            header={t('col.mandatory')}
            style={{ width: 110 }}
            body={(e: GlossaryEntry) =>
              e.isMandatory ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 7px',
                    borderRadius: 4,
                    background: 'var(--tm-danger-light)',
                    color: 'var(--tm-danger)',
                  }}
                >
                  {t('mandatory')}
                </span>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{t('optional')}</span>
              )
            }
          />
          <Column
            header={t('col.translations')}
            style={{ minWidth: 280 }}
            body={(e: GlossaryEntry) => <TranslationChips entry={e} languages={languages} />}
          />
          <Column
            header={t('col.actions')}
            style={{ width: 160, textAlign: 'right' }}
            body={(e: GlossaryEntry) => (
              <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                <Btn variant="ghost" icon="pencil" size="sm" onClick={() => onEdit(e)} aria-label={t('aria.edit', { term: e.term })} />
                <Btn variant="danger" icon="trash" size="sm" onClick={() => onDelete(e)} aria-label={t('aria.delete', { term: e.term })} />
              </div>
            )}
          />
        </DataTable>
      </div>

      {/* Mobile cards */}
      <div className="tm-table-mobile-cards">
        <div className="tm-card-list">
          {(entries ?? []).map((e) => (
            <div key={e.id} className="tm-card">
              <div className="tm-card-row">
                <KeyPathDisplay keyPath={e.term} />
                {e.isMandatory ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 4,
                      background: 'var(--tm-danger-light)',
                      color: 'var(--tm-danger)',
                      flexShrink: 0,
                    }}
                  >
                    {t('mandatory')}
                  </span>
                ) : (
                  <span style={{ fontSize: 11, color: 'var(--tm-text-3)', flexShrink: 0 }}>{t('optional')}</span>
                )}
              </div>
              {e.description && <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{e.description}</div>}
              <TranslationChips entry={e} languages={languages} />
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <Btn variant="ghost" icon="pencil" size="sm" onClick={() => onEdit(e)} aria-label={t('aria.edit', { term: e.term })} />
                <Btn variant="danger" icon="trash" size="sm" onClick={() => onDelete(e)} aria-label={t('aria.delete', { term: e.term })} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
