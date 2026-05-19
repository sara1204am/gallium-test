'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  listTranslations,
  upsertTranslation,
  updateTranslation,
  deleteTranslation,
  aiTranslateKey,
  type TranslationRow,
} from '@/lib/api/i18n';
import { ApiError } from '@/lib/api/client';

export function I18nClient() {
  const t = useTranslations('adminPages');
  const [rows, setRows] = useState<TranslationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [moduleFilter, setModuleFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);

  const [translating, setTranslating] = useState<string | null>(null);
  const [translateResult, setTranslateResult] = useState<{ rowId: string; written: number } | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [addModule, setAddModule] = useState('');
  const [addKey, setAddKey] = useState('');
  const [addLang, setAddLang] = useState('en');
  const [addValue, setAddValue] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTranslations({ module: moduleFilter || undefined, lang: langFilter || undefined, limit: 200 });
      setRows(result.items);
      setTotal(result.total);
    } catch (e) {
      setError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('i18n.errors.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, langFilter]);

  useEffect(() => { load(); }, [load]);

  function startEdit(row: TranslationRow) {
    setEditingId(row.id);
    setEditValue(row.value);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditValue('');
  }

  async function saveEdit(id: string) {
    setSaving(true);
    setError(null);
    try {
      await updateTranslation(id, editValue);
      setEditingId(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('i18n.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row: TranslationRow) {
    if (!window.confirm(t('i18n.confirmDelete', { module: row.module, key: row.key, lang: row.lang }))) return;
    setError(null);
    try {
      await deleteTranslation(row.id);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('i18n.errors.deleteFailed'));
    }
  }

  async function onAiTranslate(row: TranslationRow) {
    setTranslating(row.id);
    setTranslateResult(null);
    setError(null);
    try {
      const translations = await aiTranslateKey(row.module, row.key, row.value);
      await Promise.all(
        Object.entries(translations).map(([lang, value]) =>
          upsertTranslation({ module: row.module, key: row.key, lang, value }),
        ),
      );
      setTranslateResult({ rowId: row.id, written: Object.keys(translations).length });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? `AI translate error ${e.status}: ${e.code}` : t('i18n.errors.aiFailed'));
    } finally {
      setTranslating(null);
    }
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    try {
      await upsertTranslation({ module: addModule, key: addKey, lang: addLang, value: addValue });
      setShowAdd(false);
      setAddModule(''); setAddKey(''); setAddLang('en'); setAddValue('');
      await load();
    } catch (e) {
      setAddError(e instanceof ApiError ? `Error ${e.status}: ${e.code}` : t('i18n.errors.addFailed'));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div style={styles.wrap}>
      <div style={styles.toolbar}>
        <input style={styles.filterInput} placeholder={t('i18n.filterByModule')} value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} />
        <input style={{ ...styles.filterInput, maxWidth: 100 }} placeholder={t('i18n.langPlaceholder')} value={langFilter} onChange={(e) => setLangFilter(e.target.value)} />
        <span style={styles.count}>{loading ? t('i18n.loading') : `${rows.length} / ${total}`}</span>
        <button type="button" style={styles.addBtn} onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? t('i18n.cancel') : t('i18n.addKey')}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={onAdd} style={styles.addForm}>
          <div style={styles.formRow}>
            <Field label={t('i18n.fields.module')}>
              <input style={styles.input} value={addModule} onChange={(e) => setAddModule(e.target.value)} required maxLength={100} placeholder="dashboard" />
            </Field>
            <Field label={t('i18n.fields.key')}>
              <input style={styles.input} value={addKey} onChange={(e) => setAddKey(e.target.value)} required maxLength={255} placeholder="welcome_title" />
            </Field>
            <Field label={t('i18n.fields.lang')}>
              <input style={{ ...styles.input, maxWidth: 80 }} value={addLang} onChange={(e) => setAddLang(e.target.value)} required maxLength={5} placeholder="en" />
            </Field>
          </div>
          <Field label={t('i18n.fields.value')}>
            <textarea style={{ ...styles.input, minHeight: 60, resize: 'vertical' }} value={addValue} onChange={(e) => setAddValue(e.target.value)} required maxLength={10000} />
          </Field>
          {addError && <div style={styles.errorBox}>{addError}</div>}
          <div style={styles.formActions}>
            <button type="submit" style={styles.primaryBtn} disabled={adding}>{adding ? t('i18n.saving') : t('i18n.save')}</button>
          </div>
        </form>
      )}

      {error && <div style={styles.errorBox}>{error}</div>}
      {!loading && rows.length === 0 && <p style={styles.muted}>{t('i18n.noTranslations')}</p>}

      {rows.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('i18n.columns.module')}</th>
              <th style={styles.th}>{t('i18n.columns.key')}</th>
              <th style={styles.th}>{t('i18n.columns.lang')}</th>
              <th style={styles.th}>{t('i18n.columns.value')}</th>
              <th style={styles.th}>{t('i18n.columns.updated')}</th>
              <th style={styles.th} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} style={styles.tr}>
                <td style={styles.td}><code style={styles.code}>{row.module}</code></td>
                <td style={styles.td}><code style={styles.code}>{row.key}</code></td>
                <td style={styles.td}><code style={styles.code}>{row.lang}</code></td>
                <td style={{ ...styles.td, maxWidth: 400 }}>
                  {editingId === row.id ? (
                    <textarea
                      style={{ ...styles.input, width: '100%', minHeight: 56, resize: 'vertical', fontSize: 13 }}
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                    />
                  ) : (
                    <span style={{ fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{row.value}</span>
                  )}
                </td>
                <td style={{ ...styles.td, fontSize: 12, color: 'var(--color-muted)' }}>
                  {new Date(row.updatedAt).toLocaleDateString()}
                </td>
                <td style={{ ...styles.td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {editingId === row.id ? (
                    <>
                      <button type="button" style={styles.saveBtn} disabled={saving} onClick={() => saveEdit(row.id)}>
                        {saving ? '…' : t('i18n.save')}
                      </button>
                      <button type="button" style={styles.cancelBtn} onClick={cancelEdit} disabled={saving}>
                        {t('i18n.cancel')}
                      </button>
                    </>
                  ) : (
                    <>
                      {row.lang === 'en' && (
                        <button
                          type="button"
                          style={styles.translateBtn}
                          disabled={translating === row.id}
                          onClick={() => onAiTranslate(row)}
                          title={t('i18n.translateTitle')}
                        >
                          {translating === row.id ? '…' : t('i18n.translateBtn')}
                        </button>
                      )}
                      {translateResult?.rowId === row.id && (
                        <span style={styles.translateOk}>{t('i18n.written', { n: translateResult.written })}</span>
                      )}
                      <button type="button" style={styles.editBtn} onClick={() => startEdit(row)}>{t('i18n.edit')}</button>
                      <button type="button" style={styles.deleteBtn} onClick={() => onDelete(row)}>{t('i18n.delete')}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--color-muted)' }}>
      {label}
      {children}
    </label>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 12 },
  toolbar: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  filterInput: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 13, flex: 1, maxWidth: 220 },
  count: { fontSize: 13, color: 'var(--color-muted)', marginLeft: 'auto' },
  addBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '7px 12px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  addForm: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--color-surface, #fafafa)' },
  formRow: { display: 'grid', gridTemplateColumns: '1fr 2fr 80px', gap: 10 },
  formActions: { display: 'flex', justifyContent: 'flex-end' },
  primaryBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  errorBox: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '7px 8px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 12 },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '8px', verticalAlign: 'top' },
  code: { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '1px 5px', fontSize: 11 },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 8px', fontSize: 13, width: '100%', boxSizing: 'border-box' },
  editBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 9px', fontSize: 12, cursor: 'pointer', marginRight: 4 },
  deleteBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 9px', fontSize: 12, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
  saveBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '4px 9px', fontSize: 12, cursor: 'pointer', marginRight: 4 },
  cancelBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 9px', fontSize: 12, cursor: 'pointer' },
  translateBtn: { background: '#f0f9ff', color: '#0369a1', border: '1px solid #bae6fd', borderRadius: 'var(--radius)', padding: '4px 9px', fontSize: 12, cursor: 'pointer', marginRight: 4 },
  translateOk: { fontSize: 11, color: '#059669', marginRight: 6 },
};
