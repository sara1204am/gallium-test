'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  getCatalog,
  updateCatalog,
  deleteCatalog,
  listCatalogs,
  addDependency,
  removeDependency,
  listItems,
  createItem,
  updateItem,
  deleteItem,
  type CatalogRow,
  type CatalogItemRow,
} from '@/lib/api/catalog';
import { ApiError } from '@/lib/api/client';
import { TranslationEditor } from '@/components/catalog/TranslationEditor';
import { TranslationCell } from '@/components/catalog/TranslationCell';
import { CatalogExportDialog } from '@/components/catalog/CatalogExportDialog';
import { CatalogImportDialog } from '@/components/catalog/CatalogImportDialog';

type Tab = 'items' | 'deps' | 'settings' | 'translations';

export default function CatalogDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations('dashboardPages');

  const [catalog, setCatalog] = useState<CatalogRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('items');
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setCatalog(await getCatalog(id));
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 404) setLoadError(t('catalogs.errors.notFound'));
        else if (e.status === 403) setLoadError(t('catalogs.errors.forbidden'));
        else setLoadError(`Error: ${e.code} (${e.status}).`);
      } else {
        setLoadError(e instanceof Error ? e.message : t('catalogs.errors.unknown'));
      }
    }
  }, [id, t]);

  useEffect(() => { load(); }, [load]);

  const handleClone = async () => {
    const newCode = prompt(t('catalogs.detail.clonePrompt'), `${catalog?.code ?? ''}-copy`);
    if (!newCode) return;
    try {
      const res = await fetch(`/api/catalogs/clone`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ catalogId: id, newCode }),
      });
      if (!res.ok) throw new Error(t('catalogs.detail.cloneError'));
      const cloned = await res.json();
      router.push(`/catalogs/${cloned.id}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : t('catalogs.detail.cloneError'));
    }
  };

  const handleExport = () => setShowExport(true);

  if (loadError) {
    return (
      <main style={styles.page}>
        <div style={styles.error}>{loadError}</div>
        <Link href="/catalogs" style={styles.back}>{t('catalogs.detail.backLink')}</Link>
      </main>
    );
  }
  if (!catalog) return <main style={styles.page}><p style={styles.muted}>{t('catalogs.loading')}</p></main>;

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/catalogs">{t('catalogs.title')}</Link> /{' '}
          <code style={styles.codeInline}>{catalog.code}</code>
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{catalog.name ?? catalog.code}</h1>
          <span style={styles.scope}>
            {catalog.officeId ? t('catalogs.scopeOffice') : t('catalogs.scopeGlobal')}
          </span>
        </div>
        {catalog.description && <p style={styles.desc}>{catalog.description}</p>}
      </header>

      {/* Tabs + actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '2px solid var(--color-border)', marginBottom: 20, marginTop: 16 }}>
        <div style={{ display: 'flex', gap: 0 }}>
          {(['items', 'deps', 'settings', 'translations'] as Tab[]).map((tabId) => (
            <button
              key={tabId}
              type="button"
              style={{ ...styles.tab, ...(tab === tabId ? styles.tabActive : {}) }}
              onClick={() => setTab(tabId)}
            >
              {tabId === 'items' ? t('catalogs.detail.tabItems', { count: catalog._count.items }) : tabId === 'deps' ? t('catalogs.detail.tabDeps', { count: catalog.dependsOn.length }) : tabId === 'translations' ? t('catalogs.detail.tabTranslations') : t('catalogs.detail.tabSettings')}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={() => handleClone()} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 10px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>{t('catalogs.detail.cloneBtn')}</button>
        <button type="button" onClick={() => handleExport()} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 10px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>{t('catalogs.exportBtn')}</button>
      </div>

      {tab === 'items' && (
        <ItemsPanel catalogId={id} onCountChange={load} />
      )}
      {tab === 'deps' && (
        <DepsPanel catalog={catalog} onChanged={load} />
      )}
      {tab === 'settings' && (
        <SettingsPanel catalog={catalog} onChanged={load} onDeleted={() => router.push('/catalogs')} />
      )}
      {tab === 'translations' && (
        <div style={styles.panel}>
          <TranslationEditor
            field="name"
            label="Display name"
            context={`catalog:${catalog.code}`}
            initialTranslations={catalog.nameTranslations}
            defaultSourceLang="es"
            onChange={async (translations) => {
              try {
                await updateCatalog(catalog.id, { nameTranslations: translations });
                await load();
              } catch { /* ignore */ }
            }}
            maxLength={255}
          />
          <TranslationEditor
            field="description"
            label="Description"
            context={`catalog:${catalog.code}`}
            initialTranslations={catalog.descriptionTranslations}
            defaultSourceLang="es"
            onChange={async (translations) => {
              try {
                await updateCatalog(catalog.id, { descriptionTranslations: translations });
                await load();
              } catch { /* ignore */ }
            }}
            maxLength={5000}
            multiline
          />
        </div>
      )}

      {showExport && (
        <CatalogExportDialog
          onClose={() => setShowExport(false)}
          preselectedIds={[id]}
        />
      )}

      {showImport && (
        <CatalogImportDialog
          catalogId={id}
          catalogCode={catalog.code}
          onClose={() => { setShowImport(false); load(); }}
          onImported={() => load()}
        />
      )}
    </main>
  );
}

// ─── Items panel ──────────────────────────────────────────────────────────────

function ItemsPanel({ catalogId, onCountChange }: { catalogId: string; onCountChange: () => void }) {
  const t = useTranslations('dashboardPages');
  const [items, setItems] = useState<CatalogItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newLabelTranslations, setNewLabelTranslations] = useState<Record<string, string> | undefined>();
  const [newSort, setNewSort] = useState('0');
  const [newParentItemId, setNewParentItemId] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listItems(catalogId));
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    } finally {
      setLoading(false);
    }
  }, [catalogId, t]);

  useEffect(() => { load(); }, [load]);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createItem(catalogId, {
        code: newCode,
        label: newLabel || undefined,
        labelTranslations: newLabelTranslations,
        parentItemId: newParentItemId || undefined,
        sortOrder: Number(newSort) || 0,
      });
      setNewCode(''); setNewLabel(''); setNewLabelTranslations(undefined); setNewSort('0'); setNewParentItemId('');
      setShowAdd(false);
      await load();
      onCountChange();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    } finally {
      setSaving(false);
    }
  }

  async function onToggleActive(item: CatalogItemRow) {
    try {
      await updateItem(catalogId, item.id, { active: !item.active });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    }
  }

  async function onDelete(item: CatalogItemRow) {
    if (!window.confirm(t('catalogs.items.deleteConfirm', { label: item.label ?? item.code }))) return;
    try {
      await deleteItem(catalogId, item.id);
      await load();
      onCountChange();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    }
  }

  return (
    <div style={styles.panel}>
      {error && <div style={styles.error}>{error}</div>}
      {loading && <p style={styles.muted}>{t('catalogs.loading')}</p>}

      {!loading && (
        <>
          {!showAdd && (
            <button type="button" style={styles.addItemBtn} onClick={() => setShowAdd(true)}>
              {t('catalogs.items.addBtn')}
            </button>
          )}

          {showAdd && (
            <form onSubmit={onAdd} style={{ ...styles.addForm, flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input style={styles.inlineInput} placeholder={t('catalogs.items.codePlaceholder')} value={newCode} onChange={(e) => setNewCode(e.target.value)} required />
                <input style={{ ...styles.inlineInput, width: 70 }} placeholder={t('catalogs.items.sortPlaceholder')} type="number" value={newSort} onChange={(e) => setNewSort(e.target.value)} />
                <select style={styles.inlineInput} value={newParentItemId} onChange={(e) => setNewParentItemId(e.target.value)}>
                  <option value="">{t('catalogs.items.noParentItem')}</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>{it.label ?? it.code}</option>
                  ))}
                </select>
                <button type="submit" style={styles.saveBtn} disabled={saving}>{saving ? '…' : t('catalogs.items.save')}</button>
                <button type="button" style={styles.cancelBtn} onClick={() => setShowAdd(false)}>{t('catalogs.items.cancel')}</button>
              </div>
              <TranslationEditor
                field="label"
                label="Label"
                context={`catalog:${catalogId}`}
                defaultSourceLang="es"
                onChange={(translations) => {
                  setNewLabel(translations['es'] ?? Object.values(translations)[0] ?? '');
                  setNewLabelTranslations(translations);
                }}
                maxLength={255}
              />
            </form>
          )}

          {items.length === 0 ? (
            <p style={styles.muted}>{t('catalogs.items.empty')}</p>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>{t('catalogs.colCode')}</th>
                  <th style={styles.th}>{t('catalogs.items.colLabel')}</th>
                  <th style={styles.th}>{t('catalogs.items.colParent')}</th>
                  <th style={styles.th}>{t('catalogs.items.colSort')}</th>
                  <th style={styles.th}>{t('catalogs.items.colActive')}</th>
                  <th style={styles.th} />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    allItems={items}
                    catalogId={catalogId}
                    editing={editing === item.id}
                    onEdit={() => setEditing(item.id)}
                    onCancelEdit={() => setEditing(null)}
                    onSaved={async () => { setEditing(null); await load(); }}
                    onToggleActive={() => onToggleActive(item)}
                    onDelete={() => onDelete(item)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

interface ItemRowProps {
  item: CatalogItemRow;
  allItems: CatalogItemRow[];
  catalogId: string;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSaved: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}

function ItemRow({ item, allItems, catalogId, editing, onEdit, onCancelEdit, onSaved, onToggleActive, onDelete }: ItemRowProps) {
  const t = useTranslations('dashboardPages');
  const [code, setCode] = useState(item.code);
  const [labelTranslations, setLabelTranslations] = useState<Record<string, string> | undefined>(item.labelTranslations ?? undefined);
  const [sort, setSort] = useState(String(item.sortOrder ?? 0));
  const [parentItemId, setParentItemId] = useState(item.parentItemId ?? '');
  const [saving, setSaving] = useState(false);

  const parentItem = allItems.find((i) => i.id === item.parentItemId);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateItem(catalogId, item.id, {
        code,
        labelTranslations,
        parentItemId: parentItemId || null,
        sortOrder: Number(sort) || 0,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <tr style={styles.tr}>
        <td style={styles.td} colSpan={6}>
          <form onSubmit={onSave} style={{ ...styles.addForm, flexDirection: 'column', alignItems: 'stretch' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input style={styles.inlineInput} value={code} onChange={(e) => setCode(e.target.value)} required />
              <input style={{ ...styles.inlineInput, width: 70 }} type="number" value={sort} onChange={(e) => setSort(e.target.value)} />
              <select style={styles.inlineInput} value={parentItemId} onChange={(e) => setParentItemId(e.target.value)}>
                <option value="">{t('catalogs.items.noParent')}</option>
                {allItems.filter((i) => i.id !== item.id).map((i) => (
                  <option key={i.id} value={i.id}>{i.label ?? i.code}</option>
                ))}
              </select>
              <button type="submit" style={styles.saveBtn} disabled={saving}>{saving ? '…' : t('catalogs.items.save')}</button>
              <button type="button" style={styles.cancelBtn} onClick={onCancelEdit}>{t('catalogs.items.cancel')}</button>
            </div>
            <TranslationEditor
              field="label"
              label="Label"
              context={`catalog:${catalogId}`}
              initialTranslations={labelTranslations ?? null}
              defaultSourceLang="es"
              onChange={(translations) => setLabelTranslations(translations)}
              maxLength={255}
            />
          </form>
        </td>
      </tr>
    );
  }

  return (
    <tr style={styles.tr}>
      <td style={styles.td}><code style={{ fontFamily: 'monospace', fontSize: 13 }}>{item.code}</code></td>
      <td style={styles.td}>
        <TranslationCell
          field="label"
          context={`catalog:${catalogId}`}
          initialTranslations={item.labelTranslations}
          compact
        />
      </td>
      <td style={styles.td}>
        {parentItem ? (
          <span style={{ fontSize: 13 }}>{parentItem.label ?? parentItem.code}</span>
        ) : <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>}
      </td>
      <td style={styles.td}>{item.sortOrder ?? 0}</td>
      <td style={styles.td}>
        <button type="button" onClick={onToggleActive} style={{ ...styles.badge, cursor: 'pointer', background: item.active ? '#dcfce7' : '#f3f4f6', color: item.active ? '#166534' : '#6b7280', border: 'none' }}>
          {item.active ? t('catalogs.items.statusActive') : t('catalogs.items.statusInactive')}
        </button>
      </td>
      <td style={{ ...styles.td, textAlign: 'right' }}>
        <button type="button" style={styles.editBtn} onClick={onEdit}>{t('catalogs.actions.edit')}</button>
        <button type="button" style={styles.deleteBtn} onClick={onDelete}>{t('catalogs.actions.delete')}</button>
      </td>
    </tr>
  );
}

// ─── Dependencies panel ───────────────────────────────────────────────────────

function DepsPanel({ catalog, onChanged }: { catalog: CatalogRow; onChanged: () => void }) {
  const t = useTranslations('dashboardPages');
  const [all, setAll] = useState<CatalogRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [selectedParentId, setSelectedParentId] = useState('');

  useEffect(() => {
    listCatalogs().then(setAll).catch((e) => {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    });
  }, [t]);

  const currentDepIds = new Set(catalog.dependsOn.map((d) => d.parent.id));
  const available = all.filter((c) => c.id !== catalog.id && !currentDepIds.has(c.id));

  async function onAdd() {
    if (!selectedParentId) return;
    setAdding(true);
    setError(null);
    try {
      await addDependency(catalog.id, selectedParentId);
      setSelectedParentId('');
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    } finally {
      setAdding(false);
    }
  }

  async function onRemove(parentId: string) {
    setError(null);
    try {
      await removeDependency(catalog.id, parentId);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    }
  }

  return (
    <div style={styles.panel}>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-muted)' }}>
        {t('catalogs.deps.description')}
      </p>

      {error && <div style={styles.error}>{error}</div>}

      {catalog.dependsOn.length === 0 ? (
        <p style={styles.muted}>{t('catalogs.deps.empty')}</p>
      ) : (
        <ul style={styles.depListFull}>
          {catalog.dependsOn.map((d) => (
            <li key={d.parent.id} style={styles.depItem}>
              <code style={{ fontFamily: 'monospace', fontSize: 13 }}>{d.parent.code}</code>
              <span style={{ color: 'var(--color-muted)', fontSize: 13 }}>{d.parent.name}</span>
              <button type="button" style={styles.deleteBtn} onClick={() => onRemove(d.parent.id)}>{t('catalogs.deps.remove')}</button>
            </li>
          ))}
        </ul>
      )}

      {available.length > 0 && (
        <div style={styles.addDepRow}>
          <select style={styles.inlineInput} value={selectedParentId} onChange={(e) => setSelectedParentId(e.target.value)}>
            <option value="">{t('catalogs.deps.selectPlaceholder')}</option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>{c.code}{c.name ? ` — ${c.name}` : ''}</option>
            ))}
          </select>
          <button type="button" style={styles.saveBtn} onClick={onAdd} disabled={!selectedParentId || adding}>
            {adding ? '…' : t('catalogs.deps.addBtn')}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Settings panel ───────────────────────────────────────────────────────────

function SettingsPanel({
  catalog,
  onChanged,
  onDeleted,
}: {
  catalog: CatalogRow;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations('dashboardPages');
  const [nameTranslations, setNameTranslations] = useState<Record<string, string> | undefined>(catalog.nameTranslations ?? undefined);
  const [descriptionTranslations, setDescriptionTranslations] = useState<Record<string, string> | undefined>(catalog.descriptionTranslations ?? undefined);
  const [officeId, setOfficeId] = useState(catalog.officeId ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateCatalog(catalog.id, {
        nameTranslations,
        descriptionTranslations,
        officeId: officeId || null,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    try {
      await deleteCatalog(catalog.id);
      onDeleted();
    } catch (e) {
      setError(e instanceof ApiError ? `Error: ${e.code} (${e.status}).` : e instanceof Error ? e.message : t('catalogs.errors.unknown'));
      setConfirmDelete(false);
    }
  }

  return (
    <form onSubmit={onSave} style={styles.panel}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label style={styles.field}>
          <span style={styles.fieldLabel}>{t('catalogs.settings.codeLabel')}</span>
          <input style={{ ...styles.input, background: 'var(--color-surface, #f8fafc)' }} value={catalog.code} readOnly />
        </label>

        <TranslationEditor
          field="name"
          label={t('catalogs.settings.nameLabel')}
          context={`catalog:${catalog.code}`}
          initialTranslations={nameTranslations ?? null}
          defaultSourceLang="es"
          onChange={(translations) => setNameTranslations(translations)}
          maxLength={255}
        />

        <TranslationEditor
          field="description"
          label={t('catalogs.settings.descriptionLabel')}
          context={`catalog:${catalog.code}`}
          initialTranslations={descriptionTranslations ?? null}
          defaultSourceLang="es"
          onChange={(translations) => setDescriptionTranslations(translations)}
          maxLength={5000}
          multiline
        />

        <label style={styles.field}>
          <span style={styles.fieldLabel}>{t('catalogs.settings.officeIdLabel')}</span>
          <input style={styles.input} value={officeId} onChange={(e) => setOfficeId(e.target.value)} maxLength={50} />
        </label>
      </div>

      {saved && <div style={styles.success}>{t('catalogs.settings.saved')}</div>}
      {error && <div style={styles.error}>{error}</div>}

      <div style={styles.actions}>
        {!confirmDelete ? (
          <button type="button" onClick={() => setConfirmDelete(true)} style={styles.dangerBtn}>{t('catalogs.settings.deleteBtn')}</button>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--color-danger, #dc2626)' }}>{t('catalogs.settings.deleteConfirmMsg')}</span>
            <button type="button" onClick={onDelete} style={styles.dangerBtn}>{t('catalogs.settings.confirmBtn')}</button>
            <button type="button" onClick={() => setConfirmDelete(false)} style={styles.cancelBtn}>{t('catalogs.items.cancel')}</button>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <button type="submit" style={styles.primary} disabled={saving}>{saving ? t('catalogs.settings.saving') : t('catalogs.settings.saveBtn')}</button>
      </div>
    </form>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
// formatError removed — errors are resolved with t() directly at call sites.

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 960, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 0 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  codeInline: { fontFamily: 'monospace', fontSize: 14 },
  desc: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  scope: { fontSize: 12, padding: '3px 8px', borderRadius: 10, background: '#f1f5f9', color: '#64748b' },
  tabs: { display: 'flex', gap: 0, borderBottom: '2px solid var(--color-border)', marginBottom: 20, marginTop: 16 },
  tab: {
    background: 'none',
    border: 'none',
    padding: '8px 16px',
    fontSize: 14,
    cursor: 'pointer',
    color: 'var(--color-muted)',
    borderBottom: '2px solid transparent',
    marginBottom: -2,
  },
  tabActive: { color: 'var(--color-primary)', borderBottomColor: 'var(--color-primary)', fontWeight: 500 },
  panel: { display: 'flex', flexDirection: 'column', gap: 16 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  success: { color: '#166534', fontSize: 13, background: '#dcfce7', border: '1px solid #86efac', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  back: { color: 'var(--color-primary)', textDecoration: 'none', fontSize: 14 },
  addItemBtn: { alignSelf: 'flex-start', background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '7px 12px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  addForm: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px', background: 'var(--color-surface, #f8fafc)', borderRadius: 'var(--radius)', border: '1px solid var(--color-border)' },
  inlineInput: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 9px', fontSize: 13, minWidth: 80 },
  saveBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  cancelBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '9px 10px', verticalAlign: 'middle' },
  editBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '3px 9px', fontSize: 12, cursor: 'pointer', marginRight: 4 },
  deleteBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '3px 9px', fontSize: 12, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
  badge: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500 },
  depListFull: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  depItem: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)' },
  addDepRow: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  fieldLabel: { fontSize: 13, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  actions: { display: 'flex', gap: 8, alignItems: 'center', paddingTop: 4 },
  dangerBtn: { background: 'var(--color-danger, #dc2626)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
