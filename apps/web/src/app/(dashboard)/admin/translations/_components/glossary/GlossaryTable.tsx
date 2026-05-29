'use client';

import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Btn, Icon } from '../ui';
import type { GlossaryEntry } from '@/lib/api/translations';

export interface GlossaryTableProps {
  entries: GlossaryEntry[] | null;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  loading: boolean;
  onEdit: (entry: GlossaryEntry) => void;
  onDelete: (entry: GlossaryEntry) => void;
}

export function GlossaryTable({ entries, languages, loading, onEdit, onDelete }: GlossaryTableProps) {
  const t = useTranslations('translationManager.glossary');
  const empty = !loading && entries !== null && entries.length === 0;
  if (empty) {
    return (
      <section
        style={{
          background: '#fff',
          border: '1px dashed var(--tm-border)',
          borderRadius: 10,
          padding: '48px 24px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 8,
            background: 'var(--tm-accent-light)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 12,
          }}
        >
          <Icon name="book" size={22} color="var(--tm-accent)" />
        </div>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--tm-text)', marginBottom: 6 }}>
          No glossary entries yet
        </div>
        <div style={{ fontSize: 12, color: 'var(--tm-text-3)', maxWidth: 420, margin: '0 auto' }}>
          Add product-specific terminology your translators must use, or let AI extract candidates from
          existing translations using "Build with AI".
        </div>
      </section>
    );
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
      <DataTable
        value={entries ?? []}
        loading={loading}
        emptyMessage="No entries"
        size="small"
        responsiveLayout="scroll"
        stripedRows
      >
        <Column
          field="term"
          header="Term"
          style={{ minWidth: 160 }}
          body={(e: GlossaryEntry) => (
            <div style={{ fontWeight: 600, fontFamily: 'var(--tm-mono)', fontSize: 13 }}>{e.term}</div>
          )}
        />
        <Column
          field="description"
          header="Description"
          style={{ minWidth: 240 }}
          body={(e: GlossaryEntry) => (
            <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{e.description || '—'}</div>
          )}
        />
        <Column
          field="isMandatory"
          header="Mandatory"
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
          header="Translations"
          style={{ minWidth: 280 }}
          body={(e: GlossaryEntry) => (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {languages.map((l) => {
                const v = e.translations[l.code];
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
                    }}
                  >
                    {l.code} {v ? `· ${v}` : '· —'}
                  </span>
                );
              })}
            </div>
          )}
        />
        <Column
          header="Actions"
          style={{ width: 160, textAlign: 'right' }}
          body={(e: GlossaryEntry) => (
            <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
              <Btn variant="ghost" icon="pencil" size="sm" onClick={() => onEdit(e)} aria-label="Edit" />
              <Btn variant="danger" icon="trash" size="sm" onClick={() => onDelete(e)} aria-label="Delete" />
            </div>
          )}
        />
      </DataTable>
    </section>
  );
}
