'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';
import { InputSwitch } from 'primereact/inputswitch';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { AppDialog } from '@/components/ui/AppDialog';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { ALL_LOCALES, LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';
import {
  listCatalogs,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  cloneCatalog,
  listItems,
  createItem,
  updateItem,
  deleteItem,
  reorderItems,
  reorderCatalogTree,
  getCatalogOverlap,
  aiSuggestItems,
  aiSortItems,
  aiTranslateLabel,
  addDependency,
  removeDependency,
  type CatalogRow,
  type CatalogItemRow,
} from '@/lib/api/catalog';
import { CatalogImportDialog } from '@/components/catalog/CatalogImportDialog';
import { CatalogExportDialog } from '@/components/catalog/CatalogExportDialog';
import { CatalogTree } from './CatalogTree';
import { CatalogDialog } from './CatalogDialog';
import { ItemsTable } from './ItemsTable';
import { ItemDialog } from './ItemDialog';
import { AiTranslateAllModal } from './AiTranslateAllModal';
import { AiSuggestItemsModal } from './AiSuggestItemsModal';
import { OverlapBanner } from './OverlapBanner';
import { DependenciesDialog } from './DependenciesDialog';
import {
  DEFAULT_VIEW_SETTINGS,
  VIEW_SETTINGS_LS_KEY,
  type ViewSettings,
} from './types';
import './catalog-workbench.css';

interface CatalogWorkbenchProps {
  selectedId?: string;
}

function firstFilledLocale(labels?: Record<string, string> | null): Locale | null {
  if (!labels) return null;
  for (const l of ALL_LOCALES) {
    if (labels[l]?.trim()) return l;
  }
  return null;
}

function loadViewSettings(): ViewSettings {
  if (typeof window === 'undefined') return DEFAULT_VIEW_SETTINGS;
  try {
    const raw = window.localStorage.getItem(VIEW_SETTINGS_LS_KEY);
    if (!raw) return DEFAULT_VIEW_SETTINGS;
    return { ...DEFAULT_VIEW_SETTINGS, ...(JSON.parse(raw) as Partial<ViewSettings>) };
  } catch {
    return DEFAULT_VIEW_SETTINGS;
  }
}

export function CatalogWorkbench({ selectedId }: CatalogWorkbenchProps): ReactElement {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useRef<Toast>(null);

  const selectedCatalogId = selectedId ?? null;

  // ─── Queries ────────────────────────────────────────────────────────────────
  const { data: catalogs = [], isFetching: catalogsLoading } = useQuery<CatalogRow[]>({
    queryKey: ['catalogs'],
    queryFn: listCatalogs,
  });

  const selectedCatalog = useMemo(
    () => catalogs.find((c) => c.id === selectedCatalogId) ?? null,
    [catalogs, selectedCatalogId],
  );
  const parentCatalog = useMemo(
    () => (selectedCatalog?.parentCatalogId ? catalogs.find((c) => c.id === selectedCatalog.parentCatalogId) ?? null : null),
    [catalogs, selectedCatalog],
  );

  const { data: items = [], isFetching: itemsLoading } = useQuery<CatalogItemRow[]>({
    queryKey: ['catalog-items', selectedCatalogId],
    queryFn: () => listItems(selectedCatalogId as string),
    enabled: !!selectedCatalogId,
  });

  const { data: parentItems = [] } = useQuery<CatalogItemRow[]>({
    queryKey: ['catalog-items', parentCatalog?.id],
    queryFn: () => listItems(parentCatalog!.id),
    enabled: !!parentCatalog,
  });

  const { data: overlapRows = [] } = useQuery({
    queryKey: ['catalog-overlap', selectedCatalogId],
    queryFn: () => getCatalogOverlap(selectedCatalogId as string),
    enabled: !!selectedCatalogId,
  });

  // ─── View settings (localStorage) ────────────────────────────────────────────
  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS);
  const [viewSettingsOpen, setViewSettingsOpen] = useState(false);
  useEffect(() => { setView(loadViewSettings()); }, []);
  const setViewSetting = useCallback(<K extends keyof ViewSettings>(k: K, v: ViewSettings[K]) => {
    setView((prev) => {
      const next = { ...prev, [k]: v };
      try { window.localStorage.setItem(VIEW_SETTINGS_LS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // ─── Dialog / modal state ─────────────────────────────────────────────────────
  const [catalogDialog, setCatalogDialog] = useState<{ open: boolean; mode: 'create' | 'edit'; initial: Partial<CatalogRow> & { parentCatalogId?: string | null } }>({ open: false, mode: 'create', initial: {} });
  const [itemDialog, setItemDialog] = useState<{ open: boolean; mode: 'create' | 'edit'; initial: Partial<CatalogItemRow> & { parentItemId?: string | null } }>({ open: false, mode: 'create', initial: {} });
  const [cloneDialog, setCloneDialog] = useState<{ open: boolean; code: string; error: string | null; busy: boolean }>({ open: false, code: '', error: null, busy: false });
  const [translateAllOpen, setTranslateAllOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [depsOpen, setDepsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // ─── AI busy flags ────────────────────────────────────────────────────────────
  const [aiBusyItemId, setAiBusyItemId] = useState<string | null>(null);
  const [aiBusyGlobal, setAiBusyGlobal] = useState(false);
  const [aiBusySort, setAiBusySort] = useState(false);
  const [aiBusyDialog, setAiBusyDialog] = useState(false);
  const [savingDialog, setSavingDialog] = useState(false);
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  // ─── Table filters ──────────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [parentFilter, setParentFilter] = useState<string | null>(null);
  useEffect(() => { setSearch(''); setParentFilter(null); }, [selectedCatalogId]);

  // ─── Mobile panel toggle ────────────────────────────────────────────────────
  // On narrow screens, only one panel is visible at a time.
  // 'tree' = sidebar (catalog list), 'items' = main panel (items table).
  const [mobilePanel, setMobilePanel] = useState<'tree' | 'items'>('tree');
  useEffect(() => {
    setMobilePanel(selectedCatalogId ? 'items' : 'tree');
  }, [selectedCatalogId]);

  // ─── Derived ──────────────────────────────────────────────────────────────────
  const breadcrumb = useMemo(() => {
    if (!selectedCatalog) return [] as CatalogRow[];
    const path: CatalogRow[] = [];
    let cur: CatalogRow | undefined = selectedCatalog;
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      path.unshift(cur);
      cur = cur.parentCatalogId ? catalogs.find((c) => c.id === cur!.parentCatalogId) : undefined;
    }
    return path;
  }, [selectedCatalog, catalogs]);

  // code -> other catalog names sharing it (for per-cell warning)
  const overlapMap = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const o of overlapRows) {
      for (const code of o.sharedCodes) {
        const arr = m[code] ?? [];
        arr.push(o.name ?? o.code);
        m[code] = arr;
      }
    }
    return m;
  }, [overlapRows]);

  const missingCount = useMemo(() => {
    return items.reduce(
      (acc, it) => acc + ALL_LOCALES.filter((l) => !(it.labelTranslations?.[l]?.trim())).length,
      0,
    );
  }, [items]);

  const visibleLanguageOptions = useMemo(
    () => ALL_LOCALES.map((l) => ({ label: `${LOCALE_CONFIG[l].flag}  ${LOCALE_CONFIG[l].label}`, value: l })),
    [],
  );

  const catalogParentOptions = useMemo(() => {
    // Exclude self + descendants when editing to prevent cycles.
    const exclude = new Set<string>();
    if (catalogDialog.mode === 'edit' && catalogDialog.initial.id) {
      const stack = [catalogDialog.initial.id];
      while (stack.length) {
        const cur = stack.pop()!;
        exclude.add(cur);
        catalogs.filter((c) => c.parentCatalogId === cur).forEach((c) => { stack.push(c.id); });
      }
    }
    return catalogs
      .filter((c) => !exclude.has(c.id))
      .map((c) => ({ label: c.name ?? c.code, value: c.id, icon: c.icon }));
  }, [catalogs, catalogDialog]);

  const existingCodes = useMemo(
    () => items.filter((it) => it.id !== itemDialog.initial.id).map((it) => it.code),
    [items, itemDialog.initial.id],
  );

  const crossCatalogMap = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const o of overlapRows) {
      for (const code of o.sharedCodes) {
        const arr = m.get(code) ?? [];
        arr.push(o.name ?? o.code);
        m.set(code, arr);
      }
    }
    return m;
  }, [overlapRows]);

  // ─── Helpers ──────────────────────────────────────────────────────────────────
  const invalidateItems = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['catalog-items', selectedCatalogId] });
    void queryClient.invalidateQueries({ queryKey: ['catalog-overlap', selectedCatalogId] });
  }, [queryClient, selectedCatalogId]);
  const invalidateCatalogs = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['catalogs'] });
  }, [queryClient]);

  const showError = useCallback((e: unknown) => {
    toast.current?.show({ severity: 'error', summary: 'Error', detail: e instanceof Error ? e.message : String(e), life: 4000 });
  }, []);

  // ─── Catalog CRUD ───────────────────────────────────────────────────────────
  const openCreateRoot = () => setCatalogDialog({ open: true, mode: 'create', initial: { parentCatalogId: null } });
  const openCreateChild = (parentId: string) => setCatalogDialog({ open: true, mode: 'create', initial: { parentCatalogId: parentId } });
  const openEditCatalog = (id: string) => {
    const c = catalogs.find((x) => x.id === id);
    if (c) setCatalogDialog({ open: true, mode: 'edit', initial: c });
  };

  async function saveCatalogDialog(data: { code: string; name: string; description?: string; parentCatalogId: string | null; icon: string }) {
    try {
      if (catalogDialog.mode === 'create') {
        const created = await createCatalog({ code: data.code, name: data.name, description: data.description, parentCatalogId: data.parentCatalogId, icon: data.icon, sourceLang: 'es' });
        invalidateCatalogs();
        toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.createdCatalog'), detail: created.name ?? created.code, life: 2400 });
        router.push(`/admin/catalogs/${created.id}`);
      } else if (catalogDialog.initial.id) {
        await updateCatalog(catalogDialog.initial.id, { name: data.name, description: data.description, parentCatalogId: data.parentCatalogId, icon: data.icon, sourceLang: 'es' });
        invalidateCatalogs();
        toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.updatedCatalog'), life: 2400 });
      }
      setCatalogDialog({ open: false, mode: 'create', initial: {} });
    } catch (e) { showError(e); }
  }

  function confirmDeleteCatalog(id: string) {
    const c = catalogs.find((x) => x.id === id);
    if (!c) return;
    confirmDialog({
      message: t('catalogs.workbench.confirmDeleteCatalog', { name: c.name ?? c.code }),
      header: t('catalogs.workbench.confirmDeleteCatalogTitle'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      acceptLabel: t('catalogs.workbench.delete'),
      rejectLabel: t('catalogs.workbench.cancel'),
      accept: async () => {
        try {
          await deleteCatalog(id);
          invalidateCatalogs();
          toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.deletedCatalog'), life: 2400 });
          if (id === selectedCatalogId) {
            const fallback = catalogs.find((x) => x.id !== id);
            router.push(fallback ? `/admin/catalogs/${fallback.id}` : '/admin/catalogs');
          }
        } catch (e) { showError(e); }
      },
    });
  }

  async function onReorderTree(nodes: { id: string; parentCatalogId: string | null; sortOrder: number }[]) {
    try {
      await reorderCatalogTree(nodes);
      invalidateCatalogs();
    } catch (e) { showError(e); }
  }

  // ─── Item CRUD ──────────────────────────────────────────────────────────────
  const openAddItem = () => {
    if (!selectedCatalog) return;
    setItemDialog({ open: true, mode: 'create', initial: { parentItemId: parentFilter } });
  };
  const openEditItem = (item: CatalogItemRow) => setItemDialog({ open: true, mode: 'edit', initial: item });

  async function saveItemDialog(data: { code: string; parentItemId: string | null; labelTranslations: Record<string, string> }) {
    if (!selectedCatalog) return;
    const label = data.labelTranslations.es || Object.values(data.labelTranslations).find((v) => v?.trim()) || undefined;
    setSavingDialog(true);
    try {
      if (itemDialog.mode === 'create') {
        await createItem(selectedCatalog.id, {
          code: data.code,
          label,
          labelTranslations: data.labelTranslations,
          parentItemId: data.parentItemId ?? undefined,
        });
        toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.createdItem'), detail: data.code, life: 2200 });
      } else if (itemDialog.initial.id) {
        await updateItem(selectedCatalog.id, itemDialog.initial.id, {
          code: data.code,
          labelTranslations: data.labelTranslations,
          parentItemId: data.parentItemId,
        });
        toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.updatedItem'), life: 2200 });
      }
      invalidateItems();
      setItemDialog({ open: false, mode: 'create', initial: {} });
    } catch (e) { showError(e); }
    finally { setSavingDialog(false); }
  }

  async function inlineUpdateItem(updated: CatalogItemRow) {
    if (!selectedCatalog) return;
    setSavingItemId(updated.id);
    try {
      await updateItem(selectedCatalog.id, updated.id, {
        code: updated.code,
        labelTranslations: updated.labelTranslations ?? undefined,
        parentItemId: updated.parentItemId,
      });
      invalidateItems();
    } catch (e) { showError(e); }
    finally { setSavingItemId(null); }
  }

  function confirmDeleteItem(item: CatalogItemRow) {
    if (!selectedCatalog) return;
    confirmDialog({
      message: t('catalogs.workbench.confirmDeleteItem'),
      header: t('catalogs.workbench.confirmDeleteItemTitle'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      acceptLabel: t('catalogs.workbench.delete'),
      rejectLabel: t('catalogs.workbench.cancel'),
      accept: async () => {
        try {
          await deleteItem(selectedCatalog.id, item.id);
          invalidateItems();
          toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.deletedItem'), life: 2200 });
        } catch (e) { showError(e); }
      },
    });
  }

  async function duplicateItem(item: CatalogItemRow) {
    if (!selectedCatalog) return;
    const existing = new Set(items.map((it) => it.code));
    let candidate = `${item.code}-copy`;
    let n = 2;
    while (existing.has(candidate)) { candidate = `${item.code}-copy-${n}`; n++; }
    const maxSort = Math.max(0, ...items.map((it) => it.sortOrder ?? 0));
    try {
      await createItem(selectedCatalog.id, {
        code: candidate,
        label: item.label ?? undefined,
        labelTranslations: item.labelTranslations ?? undefined,
        parentItemId: item.parentItemId ?? undefined,
        sortOrder: maxSort + 10,
      });
      invalidateItems();
      toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.createdItem'), detail: candidate, life: 2200 });
    } catch (e) { showError(e); }
  }

  // ─── Reorder ──────────────────────────────────────────────────────────────────
  async function onReorderRows(ordered: CatalogItemRow[]) {
    if (!selectedCatalog) return;
    try {
      await reorderItems(selectedCatalog.id, ordered.map((it, i) => ({ id: it.id, sortOrder: (i + 1) * 10 })));
      invalidateItems();
    } catch (e) { showError(e); }
  }

  async function setItemSortOrder(itemId: string, requestedPosition: number) {
    if (!selectedCatalog) return;
    const sorted = items.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const idx = sorted.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const target = Math.max(1, Math.min(sorted.length, Math.round(requestedPosition / 10)));
    const [moved] = sorted.splice(idx, 1);
    if (!moved) return;
    sorted.splice(target - 1, 0, moved);
    try {
      await reorderItems(selectedCatalog.id, sorted.map((it, i) => ({ id: it.id, sortOrder: (i + 1) * 10 })));
      invalidateItems();
    } catch (e) { showError(e); }
  }

  // ─── AI ─────────────────────────────────────────────────────────────────────
  async function aiFillRow(item: CatalogItemRow) {
    if (!selectedCatalog) return;
    const src = firstFilledLocale(item.labelTranslations);
    if (!src) {
      toast.current?.show({ severity: 'info', summary: 'AI', detail: t('catalogs.workbench.aiHint'), life: 2600 });
      return;
    }
    const missing = ALL_LOCALES.filter((l) => !(item.labelTranslations?.[l]?.trim()));
    if (!missing.length) {
      toast.current?.show({ severity: 'info', summary: 'AI', detail: t('catalogs.workbench.aiCompleted'), life: 2200 });
      return;
    }
    setAiBusyItemId(item.id);
    try {
      const res = await aiTranslateLabel({ catalogId: selectedCatalog.id, text: item.labelTranslations?.[src] ?? '', sourceLang: src, targetLocales: missing, context: `catalog:${selectedCatalog.code}` });
      await updateItem(selectedCatalog.id, item.id, { labelTranslations: { ...item.labelTranslations, ...res } });
      invalidateItems();
      toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.aiCompleted'), detail: item.code, life: 2200 });
    } catch (e) { showError(e); } finally { setAiBusyItemId(null); }
  }

  async function aiFillAll() {
    if (!selectedCatalog) return;
    const candidates = items.filter((it) => ALL_LOCALES.some((l) => !(it.labelTranslations?.[l]?.trim())));
    if (!candidates.length) {
      toast.current?.show({ severity: 'info', summary: 'AI', detail: t('catalogs.workbench.aiCompleted'), life: 2200 });
      return;
    }
    setAiBusyGlobal(true);
    let ok = 0; let failed = 0;
    for (const it of candidates) {
      const src = firstFilledLocale(it.labelTranslations);
      if (!src) { failed++; continue; }
      const missing = ALL_LOCALES.filter((l) => !(it.labelTranslations?.[l]?.trim()));
      try {
        const res = await aiTranslateLabel({ catalogId: selectedCatalog.id, text: it.labelTranslations?.[src] ?? '', sourceLang: src, targetLocales: missing, context: `catalog:${selectedCatalog.code}` });
        await updateItem(selectedCatalog.id, it.id, { labelTranslations: { ...it.labelTranslations, ...res } });
        ok++;
      } catch { failed++; }
    }
    invalidateItems();
    setAiBusyGlobal(false);
    toast.current?.show({ severity: failed ? 'warn' : 'success', summary: t('catalogs.workbench.aiCompleted'), detail: `${ok} OK · ${failed}`, life: 3000 });
  }

  async function aiFillDialog(
    snapshot: { code: string; labelTranslations: Record<string, string> },
    merge: (r: Record<string, string>) => void,
    onlyLocales?: Locale[],
    overwrite?: boolean,
  ) {
    if (!selectedCatalog) return;
    const src = firstFilledLocale(snapshot.labelTranslations);
    if (!src) {
      toast.current?.show({ severity: 'info', summary: 'AI', detail: t('catalogs.workbench.aiHint'), life: 2600 });
      return;
    }
    const targets = (onlyLocales && onlyLocales.length)
      ? onlyLocales
      : ALL_LOCALES.filter((l) => overwrite || !(snapshot.labelTranslations?.[l]?.trim()));
    if (!targets.length) return;
    setAiBusyDialog(true);
    try {
      const res = await aiTranslateLabel({ catalogId: selectedCatalog.id, text: snapshot.labelTranslations[src] ?? '', sourceLang: src, targetLocales: targets, context: `catalog:${selectedCatalog.code}` });
      merge(res);
    } catch (e) { showError(e); } finally { setAiBusyDialog(false); }
  }

  async function aiSort() {
    if (!selectedCatalog || items.length < 2) return;
    setAiBusySort(true);
    try {
      const orderedIds = await aiSortItems({ catalogId: selectedCatalog.id, hint: parentCatalog ? `Parent catalog: ${parentCatalog.name ?? parentCatalog.code}` : undefined });
      await reorderItems(selectedCatalog.id, orderedIds.map((id, i) => ({ id, sortOrder: (i + 1) * 10 })));
      invalidateItems();
      toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.aiCompleted'), life: 2400 });
    } catch (e) { showError(e); } finally { setAiBusySort(false); }
  }

  async function applyTranslateAll(toLang: Locale, mapping: Record<string, string>) {
    if (!selectedCatalog) return;
    setTranslateAllOpen(false);
    try {
      for (const [itemId, text] of Object.entries(mapping)) {
        const it = items.find((x) => x.id === itemId);
        if (!it) continue;
        await updateItem(selectedCatalog.id, itemId, { labelTranslations: { ...it.labelTranslations, [toLang]: text } });
      }
      invalidateItems();
      toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.aiCompleted'), detail: `${Object.keys(mapping).length}`, life: 2500 });
    } catch (e) { showError(e); }
  }

  async function applySuggestions(suggested: { code: string; parentItemId: string | null; labelTranslations: Record<string, string> }[]) {
    if (!selectedCatalog) return;
    setSuggestOpen(false);
    const existing = new Set(items.map((it) => it.code));
    const maxSort = Math.max(0, ...items.map((it) => it.sortOrder ?? 0));
    let i = 0;
    try {
      for (const s of suggested) {
        if (existing.has(s.code)) continue;
        i++;
        const label = s.labelTranslations.es || Object.values(s.labelTranslations).find((v) => v?.trim()) || undefined;
        await createItem(selectedCatalog.id, {
          code: s.code,
          label,
          labelTranslations: s.labelTranslations,
          parentItemId: s.parentItemId ?? undefined,
          sortOrder: maxSort + i * 10,
        });
      }
      invalidateItems();
      toast.current?.show({ severity: 'success', summary: t('catalogs.workbench.aiSuggested'), detail: `${i}`, life: 2500 });
    } catch (e) { showError(e); }
  }

  // ─── Render ───────────────────────────────────────────────────────────────────
  const sidebarFooter = (
    <div>
      <button
        type="button"
        className="sidebar-footer-title-btn"
        onClick={() => setViewSettingsOpen((v) => !v)}
        aria-expanded={viewSettingsOpen}
      >
        <i className="pi pi-sliders-h" style={{ fontSize: 10 }} />
        {t('catalogs.workbench.viewSettings')}
        <i
          className={`pi ${viewSettingsOpen ? 'pi-chevron-up' : 'pi-chevron-down'}`}
          style={{ marginLeft: 'auto', fontSize: 10 }}
        />
      </button>
      {viewSettingsOpen && (
        <>
          <div className="sidebar-footer-row">
            <span className="label">{t('catalogs.workbench.density')}</span>
            <SelectButton
              value={view.density}
              onChange={(e) => e.value && setViewSetting('density', e.value as ViewSettings['density'])}
              options={[
                { label: t('catalogs.workbench.compact'), value: 'compact' },
                { label: t('catalogs.workbench.normal'), value: 'normal' },
              ]}
              optionLabel="label"
              optionValue="value"
              allowEmpty={false}
            />
          </div>
          <div className="sidebar-footer-row">
            <span className="label">{t('catalogs.workbench.showIds')}</span>
            <InputSwitch checked={view.showIds} onChange={(e) => setViewSetting('showIds', !!e.value)} />
          </div>
          <div className="sidebar-footer-row">
            <span className="label">{t('catalogs.workbench.pinValueCol')}</span>
            <InputSwitch checked={view.pinFirstCol} onChange={(e) => setViewSetting('pinFirstCol', !!e.value)} />
          </div>
          <div className="sidebar-footer-row">
            <span className="label">{t('catalogs.workbench.pinActionsCol')}</span>
            <InputSwitch checked={view.pinLastCol} onChange={(e) => setViewSetting('pinLastCol', !!e.value)} />
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="app-shell">
      <Toast ref={toast} position="top-right" />
      <ConfirmDialog pt={{ root: { className: "g-confirm" } }} />

      <div className={`app-body mobile-${mobilePanel}`}>
        <CatalogTree
          catalogs={catalogs}
          loading={catalogsLoading}
          selectedCatalogId={selectedCatalogId}
          onSelect={(id) => router.push(`/admin/catalogs/${id}`)}
          onAddRoot={openCreateRoot}
          onAddChild={openCreateChild}
          onEdit={openEditCatalog}
          onDelete={confirmDeleteCatalog}
          onReorder={onReorderTree}
          footer={sidebarFooter}
        />

        <main className="app-main">
          {!selectedCatalog ? (
            <>
              <div className="empty-state">
                <i className="pi pi-folder-open" />
                <h3>{t('catalogs.workbench.noCatalog')}</h3>
                <p>{t('catalogs.workbench.noCatalogHint')}</p>
                <Button
                  icon="pi pi-download"
                  label={t('catalogs.workbench.export')}
                  outlined
                  className="empty-state-export-btn"
                  loading={catalogsLoading}
                  onClick={() => setExportOpen(true)}
                />
              </div>
            </>
          ) : (
            <>
              <div className="main-header">
                <button
                  type="button"
                  className="mobile-back-btn"
                  onClick={() => setMobilePanel('tree')}
                >
                  <i className="pi pi-arrow-left" />
                  {t('catalogs.workbench.appTitle')}
                </button>
                <div className="main-header-top">
                  <div className="main-header-meta">
                    <div className="breadcrumb-text">
                      {breadcrumb.map((c, i) => (
                        <span key={c.id}>
                          {i > 0 && <span style={{ margin: '0 6px', color: '#cbd5e1' }}>›</span>}
                          {i === breadcrumb.length - 1
                            ? <b style={{ color: '#1f2937' }}>{c.name ?? c.code}</b>
                            : <button type="button" onClick={() => router.push(`/admin/catalogs/${c.id}`)} style={{ cursor: 'pointer', color: '#6b7280', background: 'none', border: 'none', padding: 0, font: 'inherit' }}>{c.name ?? c.code}</button>}
                        </span>
                      ))}
                    </div>
                    <h1>
                      <i className={`pi ${selectedCatalog.icon || 'pi-folder'}`} style={{ marginRight: 10, fontSize: 18, color: '#6366f1' }} />
                      {selectedCatalog.name ?? selectedCatalog.code}
                    </h1>
                    {selectedCatalog.description && <p className="desc">{selectedCatalog.description}</p>}
                  </div>
                  <div className="main-stats">
                    <div className="stat">
                      <span className="stat-value">{items.length}</span>
                      <span className="stat-label">{t('catalogs.workbench.itemsLabel')}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-value">{view.visibleLanguages.length}</span>
                      <span className="stat-label">{t('catalogs.workbench.languages')}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-value" style={{ color: missingCount > 0 ? '#f59e0b' : '#10b981' }}>{missingCount}</span>
                      <span className="stat-label">{t('catalogs.workbench.missing')}</span>
                    </div>
                  </div>
                </div>
                <div className="main-header-actions">
                  <Button icon="pi pi-sitemap" label={t('catalogs.workbench.dependencies')} size="small" text severity="secondary" onClick={() => setDepsOpen(true)} />
                  <Button icon="pi pi-copy" label={t('catalogs.workbench.clone')} size="small" text severity="secondary" onClick={() => {
                    setCloneDialog({ open: true, code: `${selectedCatalog.code}-copy`, error: null, busy: false });
                  }} />
                  <Button icon="pi pi-upload" label={t('catalogs.workbench.import')} size="small" text severity="secondary" onClick={() => setImportOpen(true)} />
                  <Button icon="pi pi-download" label={t('catalogs.workbench.export')} size="small" text severity="secondary" onClick={() => setExportOpen(true)} />
                </div>
              </div>

              <div className="main-body">
                <OverlapBanner
                  overlaps={overlapRows.map((o) => ({ catalogId: o.catalogId, name: o.name, code: o.code, count: o.count }))}
                  onOpenCatalog={(id) => router.push(`/admin/catalogs/${id}`)}
                />
                <ItemsTable
                  catalog={selectedCatalog}
                  items={items}
                  itemsLoading={itemsLoading}
                  parentCatalog={parentCatalog}
                  parentItems={parentItems}
                  visibleLanguages={view.visibleLanguages}
                  density={view.density}
                  showIds={view.showIds}
                  pinFirstCol={view.pinFirstCol}
                  pinLastCol={view.pinLastCol}
                  search={search}
                  onSearch={setSearch}
                  parentFilter={parentFilter}
                  onParentFilter={setParentFilter}
                  overlap={overlapMap}
                  aiBusyItemId={aiBusyItemId}
                  aiBusyGlobal={aiBusyGlobal}
                  aiBusySort={aiBusySort}
                  savingItemId={savingItemId}
                  onUpdate={inlineUpdateItem}
                  onSetSortOrder={setItemSortOrder}
                  onEdit={openEditItem}
                  onDelete={confirmDeleteItem}
                  onDuplicate={duplicateItem}
                  onAddItem={openAddItem}
                  onAiFillRow={aiFillRow}
                  onAiFillAll={aiFillAll}
                  onAiTranslateAll={() => setTranslateAllOpen(true)}
                  onAiSuggest={() => setSuggestOpen(true)}
                  onAiSort={aiSort}
                  onReorderRows={onReorderRows}
                  visibleLanguageOptions={visibleLanguageOptions}
                  onVisibleLanguagesChange={(langs) => setViewSetting('visibleLanguages', langs.length ? langs : (['es'] as Locale[]))}
                />
              </div>
            </>
          )}
        </main>
      </div>

      {/* Dialogs */}
      <CatalogDialog
        open={catalogDialog.open}
        mode={catalogDialog.mode}
        initial={catalogDialog.initial}
        parentOptions={catalogParentOptions}
        onClose={() => setCatalogDialog({ open: false, mode: 'create', initial: {} })}
        onSave={saveCatalogDialog}
      />
      {selectedCatalog && (
        <ItemDialog
          open={itemDialog.open}
          mode={itemDialog.mode}
          initial={itemDialog.initial}
          catalog={selectedCatalog}
          parentCatalog={parentCatalog}
          parentItems={parentItems}
          existingCodes={existingCodes}
          crossCatalog={crossCatalogMap}
          aiBusy={aiBusyDialog}
          saving={savingDialog}
          onClose={() => setItemDialog({ open: false, mode: 'create', initial: {} })}
          onSave={saveItemDialog}
          onAiFill={aiFillDialog}
        />
      )}
      {selectedCatalog && translateAllOpen && (
        <AiTranslateAllModal
          open={translateAllOpen}
          items={items}
          defaultFrom={'es'}
          defaultTo={view.visibleLanguages.find((l) => l !== 'es') ?? 'en'}
          onClose={() => setTranslateAllOpen(false)}
          onApply={applyTranslateAll}
          translate={(input) => aiTranslateLabel({ catalogId: selectedCatalog.id, ...input })}
        />
      )}
      {selectedCatalog && suggestOpen && (
        <AiSuggestItemsModal
          open={suggestOpen}
          catalog={selectedCatalog}
          parentCatalog={parentCatalog}
          parentItems={parentItems}
          initialParentItemId={parentFilter}
          targetLocales={view.visibleLanguages}
          onClose={() => setSuggestOpen(false)}
          onApply={applySuggestions}
          suggest={(input) => aiSuggestItems({ catalogId: selectedCatalog.id, ...input })}
        />
      )}
      {selectedCatalog && depsOpen && (
        <DependenciesDialog
          open={depsOpen}
          catalog={selectedCatalog}
          allCatalogs={catalogs}
          onClose={() => setDepsOpen(false)}
          onAdd={async (parentId) => { await addDependency(selectedCatalog.id, parentId); invalidateCatalogs(); }}
          onRemove={async (parentId) => { await removeDependency(selectedCatalog.id, parentId); invalidateCatalogs(); }}
        />
      )}
      {selectedCatalog && importOpen && (
        <CatalogImportDialog
          catalogId={selectedCatalog.id}
          catalogCode={selectedCatalog.code}
          onClose={() => setImportOpen(false)}
          onImported={() => invalidateItems()}
        />
      )}
      {exportOpen && (
        <CatalogExportDialog
          onClose={() => setExportOpen(false)}
          preselectedIds={selectedCatalog ? [selectedCatalog.id] : undefined}
        />
      )}

      {/* Clone dialog */}
      {selectedCatalog && (
        <AppDialog
          visible={cloneDialog.open}
          onHide={() => setCloneDialog({ open: false, code: '', error: null, busy: false })}
          header={
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="pi pi-copy" />
              {t('catalogs.workbench.cloneTitle')}
              <Tag value={selectedCatalog.name ?? selectedCatalog.code} severity="secondary" style={{ marginLeft: 8, fontWeight: 500 }} />
            </span>
          }
          style={{ width: 420, maxWidth: '95vw' }}
          modal
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Button
                label={t('catalogs.workbench.cancel')}
                icon="pi pi-times"
                text
                disabled={cloneDialog.busy}
                onClick={() => setCloneDialog({ open: false, code: '', error: null, busy: false })}
              />
              <Button
                label={cloneDialog.busy ? t('catalogs.workbench.aiRunning') : t('catalogs.workbench.cloneBtn')}
                icon={cloneDialog.busy ? 'pi pi-spin pi-spinner' : 'pi pi-copy'}
                disabled={cloneDialog.busy || !cloneDialog.code.trim() || !/^[a-z0-9_-]+$/.test(cloneDialog.code.trim()) || cloneDialog.code.trim().length > 100}
                onClick={async () => {
                  const code = cloneDialog.code.trim();
                  if (!code || !/^[a-z0-9_-]+$/.test(code) || code.length > 100) return;
                  setCloneDialog((d) => ({ ...d, busy: true, error: null }));
                  try {
                    const c = await cloneCatalog(selectedCatalog.id, code);
                    invalidateCatalogs();
                    setCloneDialog({ open: false, code: '', error: null, busy: false });
                    router.push(`/admin/catalogs/${c.id}`);
                  } catch (e) {
                    setCloneDialog((d) => ({ ...d, busy: false, error: e instanceof Error ? e.message : String(e) }));
                  }
                }}
              />
            </div>
          }
        >
          <div style={{ marginBottom: 4 }}>
            <label className="field-label">{t('catalogs.workbench.cloneNewCodeLabel')}</label>
            <InputText
              value={cloneDialog.code}
              onChange={(e) => {
                const v = e.target.value.replace(/[^a-z0-9_-]/g, '').toLowerCase();
                setCloneDialog((d) => ({ ...d, code: v, error: null }));
              }}
              placeholder={t('catalogs.workbench.cloneCodePlaceholder')}
              style={{ width: '100%', fontFamily: 'ui-monospace, monospace' }}
              maxLength={100}
              autoFocus
              invalid={!!cloneDialog.code && !/^[a-z0-9_-]+$/.test(cloneDialog.code)}
            />
            <div style={{ minHeight: 18, marginTop: 2 }}>
              {cloneDialog.code && !/^[a-z0-9_-]+$/.test(cloneDialog.code) ? (
                <div className="field-error" style={{ margin: 0 }}>{t('catalogs.workbench.cloneCodeInvalid')}</div>
              ) : cloneDialog.code.length > 0 ? (
                <span style={{
                  float: 'right',
                  fontSize: 11,
                  userSelect: 'none',
                  color: cloneDialog.code.length >= 100 ? '#dc2626' : cloneDialog.code.length >= 80 ? '#d97706' : '#9ca3af',
                }}>
                  {cloneDialog.code.length} / 100
                </span>
              ) : null}
            </div>
            {cloneDialog.error && (
              <div className="field-error" style={{ marginTop: 4 }}>{cloneDialog.error}</div>
            )}
          </div>
        </AppDialog>
      )}
    </div>
  );
}
