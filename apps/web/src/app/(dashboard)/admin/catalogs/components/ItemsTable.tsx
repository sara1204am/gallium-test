'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import type {
  DataTableRowReorderEvent,
  DataTableSortEvent,
} from 'primereact/datatable';
import { Column } from 'primereact/column';
import type { ColumnEditorOptions, ColumnEvent } from 'primereact/column';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { MultiSelect } from 'primereact/multiselect';
import { IconField } from 'primereact/iconfield';
import { InputIcon } from 'primereact/inputicon';
import { ProgressSpinner } from 'primereact/progressspinner';
import { ALL_LOCALES, LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';
import type { CatalogRow, CatalogItemRow } from './types';

interface ItemsTableProps {
  catalog: CatalogRow;
  items: CatalogItemRow[];
  itemsLoading?: boolean;
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];
  visibleLanguages: Locale[];
  density: 'compact' | 'normal';
  showIds: boolean;
  pinFirstCol: boolean;
  pinLastCol: boolean;
  search: string;
  onSearch: (v: string) => void;
  parentFilter: string | null;
  onParentFilter: (v: string | null) => void;
  overlap: Record<string, string[]>;
  aiBusyItemId: string | null;
  aiBusyGlobal: boolean;
  aiBusySort: boolean;
  savingItemId: string | null;
  onUpdate: (item: CatalogItemRow) => void;
  onSetSortOrder: (itemId: string, position: number) => void;
  onEdit: (item: CatalogItemRow) => void;
  onDelete: (item: CatalogItemRow) => void;
  onDuplicate: (item: CatalogItemRow) => void;
  onAddItem: () => void;
  onAiFillRow: (item: CatalogItemRow) => void;
  onAiFillAll: () => void;
  onAiTranslateAll: () => void;
  onAiSuggest: () => void;
  onAiSort: () => void;
  onReorderRows: (ordered: CatalogItemRow[]) => void;
  visibleLanguageOptions: { label: string; value: Locale }[];
  onVisibleLanguagesChange: (langs: Locale[]) => void;
}

/** Resolve the human label for a parent catalog item (label, then code). */
function parentDisplay(item: CatalogItemRow): string {
  return item.label ?? item.code;
}

/** Standalone language-cell editor that seeds PrimeReact's editor state with the
 *  current label so blur-without-typing keeps the existing value. */
function LangCellEditor({
  options,
  locale,
}: {
  options: ColumnEditorOptions;
  locale: Locale;
}): ReactElement {
  const row = options.rowData as CatalogItemRow;
  const initial = row.labelTranslations?.[locale] ?? '';
  const value = options.value as string | undefined | null;

  useEffect(() => {
    if (value === undefined || value === null) {
      options.editorCallback?.(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <InputText
      autoFocus
      value={value ?? initial}
      onChange={(e) => options.editorCallback?.(e.target.value)}
      dir={LOCALE_CONFIG[locale].dir}
      style={{ width: '100%', fontSize: 13 }}
    />
  );
}

export function ItemsTable(props: ItemsTableProps): ReactElement {
  const {
    catalog,
    items,
    itemsLoading = false,
    parentCatalog,
    parentItems,
    visibleLanguages,
    density,
    showIds,
    pinFirstCol,
    pinLastCol,
    search,
    onSearch,
    parentFilter,
    onParentFilter,
    overlap,
    aiBusyItemId,
    aiBusyGlobal,
    aiBusySort,
    savingItemId,
    onUpdate,
    onSetSortOrder,
    onEdit,
    onDelete,
    onDuplicate,
    onAddItem,
    onAiFillRow,
    onAiFillAll,
    onAiTranslateAll,
    onAiSuggest,
    onAiSort,
    onReorderRows,
    visibleLanguageOptions,
    onVisibleLanguagesChange,
  } = props;

  const t = useTranslations('dashboardPages');

  // Resolve a parentItemId to its display label.
  const parentLabelFor = useCallback(
    (parentItemId: string | null): string | null => {
      if (!parentCatalog || !parentItemId) return null;
      const p = parentItems.find((pi) => pi.id === parentItemId);
      if (!p) return parentItemId;
      return parentDisplay(p);
    },
    [parentCatalog, parentItems],
  );

  // Filtered + searched rows, sorted by sortOrder before any user-driven sort.
  const filteredItems = useMemo(() => {
    const q = (search || '').trim().toLowerCase();
    return items
      .filter((it) => {
        if (parentFilter && it.parentItemId !== parentFilter) return false;
        if (!q) return true;
        if (it.code?.toLowerCase().includes(q)) return true;
        return Object.values(it.labelTranslations || {}).some(
          (v) => v && v.toLowerCase().includes(q),
        );
      })
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [items, search, parentFilter]);

  // Column-sort state. When null we use sortOrder ordering + manual drag reorder.
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<1 | 0 | -1 | null>(0);
  const isManualOrder = sortField === null;

  const onSort = (e: DataTableSortEvent) => {
    setSortField((e.sortField as string) || null);
    setSortOrder((e.sortOrder as 1 | 0 | -1 | null) ?? 0);
  };
  const resetSort = () => {
    setSortField(null);
    setSortOrder(0);
  };

  // Missing-label counts per visible language.
  const missingByLang = useMemo(() => {
    const m: Record<string, number> = {};
    visibleLanguages.forEach((locale) => {
      m[locale] = items.filter(
        (it) => !(it.labelTranslations?.[locale] && it.labelTranslations[locale].trim()),
      ).length;
    });
    return m;
  }, [items, visibleLanguages]);

  // ─── Editors ──────────────────────────────────────────────────────────────
  const textEditor = (options: ColumnEditorOptions) => (
    <InputText
      autoFocus
      value={(options.value as string) ?? ''}
      onChange={(e) => options.editorCallback?.(e.target.value)}
      style={{ width: '100%', fontSize: 13 }}
    />
  );

  const parentEditor = (options: ColumnEditorOptions) => (
    <Dropdown
      value={options.value}
      options={parentItems.map((p) => ({
        label: parentDisplay(p),
        value: p.id,
        item: p,
      }))}
      optionLabel="label"
      optionValue="value"
      filter
      placeholder={t('catalogs.workbench.parent')}
      onChange={(e) => options.editorCallback?.(e.value)}
      itemTemplate={(opt: { item: CatalogItemRow; label: string }) => (
        <span>
          <span className="cell-value" style={{ marginRight: 6 }}>
            {opt.item.code}
          </span>
          {opt.label}
        </span>
      )}
      style={{ width: '100%', minWidth: 220 }}
    />
  );

  const sortOrderEditor = (options: ColumnEditorOptions) => {
    const row = options.rowData as CatalogItemRow;
    return (
      <InputNumber
        value={(options.value as number) ?? row.sortOrder ?? 0}
        onValueChange={(e) => options.editorCallback?.(e.value)}
        showButtons={false}
        min={0}
        max={99999}
        autoFocus
        inputStyle={{ width: 70, fontSize: 13, textAlign: 'center', padding: '4px 6px' }}
        inputClassName="sortorder-editor-input"
      />
    );
  };

  // ─── Cell renderers ─────────────────────────────────────────────────────────
  const valueBody = (row: CatalogItemRow) => {
    const shared = overlap?.[row.code];
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <span className="cell-value">{row.code}</span>
        {shared && shared.length > 0 && (
          <i
            className="pi pi-exclamation-triangle"
            style={{ fontSize: 11, color: '#f59e0b', cursor: 'help' }}
            title={`${t('catalogs.workbench.duplicateAcrossCatalogsBody')} ${shared.join(', ')}`}
          />
        )}
      </span>
    );
  };

  const idBody = (row: CatalogItemRow) => <span className="cell-id">{row.id}</span>;

  const parentBody = (row: CatalogItemRow) => {
    if (!parentCatalog) return <span className="dim">—</span>;
    if (!row.parentItemId)
      return (
        <span className="dim" style={{ fontStyle: 'italic' }}>
          {t('catalogs.workbench.addParent')}
        </span>
      );
    const label = parentLabelFor(row.parentItemId);
    return (
      <span className="cell-parent">
        <i className="pi pi-link" style={{ fontSize: 10 }} />
        {label || row.parentItemId}
      </span>
    );
  };

  const langBody = (locale: Locale) => (row: CatalogItemRow) => {
    const text = row.labelTranslations?.[locale];
    if (!text || !text.trim()) {
      return <span className="cell-label missing" />;
    }
    return (
      <span className={`cell-label ${LOCALE_CONFIG[locale].dir === 'rtl' ? 'rtl' : ''}`}>
        {text}
      </span>
    );
  };

  const sortOrderBody = (row: CatalogItemRow) => (
    <span className="cell-sort-order">{row.sortOrder ?? '—'}</span>
  );

  const actionsBody = (row: CatalogItemRow) => {
    // Row is blocked while its per-row AI fill or an inline save is running.
    if (savingItemId === row.id || aiBusyItemId === row.id) {
      return (
        <div className="row-saving">
          <i className="pi pi-spin pi-spinner" style={{ fontSize: 14, color: '#6366f1' }} />
        </div>
      );
    }
    return (
      <div className="row-actions">
        <Button
          icon="pi pi-sparkles"
          rounded
          text
          size="small"
          tooltip={t('catalogs.workbench.aiFillRow')}
          tooltipOptions={{ position: 'top' }}
          disabled={aiBusyGlobal}
          onClick={() => onAiFillRow(row)}
          style={{ color: '#7c3aed' }}
        />
        <Button
          icon="pi pi-pencil"
          rounded
          text
          size="small"
          tooltip={t('catalogs.workbench.edit')}
          tooltipOptions={{ position: 'top' }}
          onClick={() => onEdit(row)}
        />
        <Button
          icon="pi pi-copy"
          rounded
          text
          size="small"
          severity="secondary"
          tooltip={t('catalogs.workbench.duplicate')}
          tooltipOptions={{ position: 'top' }}
          onClick={() => onDuplicate(row)}
        />
        <Button
          icon="pi pi-trash"
          rounded
          text
          size="small"
          severity="danger"
          tooltip={t('catalogs.workbench.delete')}
          tooltipOptions={{ position: 'top' }}
          onClick={() => onDelete(row)}
        />
      </div>
    );
  };

  // ─── Edit complete handler ──────────────────────────────────────────────────
  const onCellEditComplete = (e: ColumnEvent) => {
    const row = e.rowData as CatalogItemRow;
    const { newValue, field } = e;
    if (field === 'code') {
      const trimmed = String(newValue ?? '').trim();
      if (!trimmed || trimmed === row.code) return;
      onUpdate({ ...row, code: trimmed });
    } else if (field === 'parentItemId') {
      const next = (newValue as string | null) ?? null;
      if (next === row.parentItemId) return;
      onUpdate({ ...row, parentItemId: next });
    } else if (field === 'sortOrder') {
      if (newValue === null || newValue === undefined) return;
      const n = Math.max(1, Number(newValue) || 0);
      if (Math.round(row.sortOrder ?? 0) === Math.round(n)) return;
      onSetSortOrder(row.id, n);
    } else if (typeof field === 'string' && field.startsWith('lang:')) {
      const locale = field.slice(5) as Locale;
      if (newValue === undefined || newValue === null) return;
      const current = row.labelTranslations?.[locale] ?? '';
      const v = String(newValue);
      if (v === current) return;
      onUpdate({
        ...row,
        labelTranslations: { ...row.labelTranslations, [locale]: v },
      });
    }
  };

  // ─── Drag-to-pan horizontal scroll ──────────────────────────────────────────
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const wrap = wrapperRef.current;
    if (!wrap) return;
    const scroller = wrap.querySelector<HTMLElement>('.p-datatable-wrapper');
    if (!scroller) return;
    let down = false;
    let startX = 0;
    let startScroll = 0;
    let didMove = false;

    function isInteractive(target: HTMLElement): boolean {
      return !!target.closest(
        'button, a, input, textarea, select, .p-dropdown, .p-multiselect, ' +
          '.p-row-editor-init, .p-datatable-reorderablerow-handle, .p-editable-column',
      );
    }
    function onDown(e: MouseEvent) {
      if (e.button !== 0) return;
      if (isInteractive(e.target as HTMLElement)) return;
      down = true;
      didMove = false;
      startX = e.pageX;
      startScroll = scroller!.scrollLeft;
      scroller!.classList.add('is-dragging');
    }
    function onMove(e: MouseEvent) {
      if (!down) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 4) didMove = true;
      scroller!.scrollLeft = startScroll - dx;
    }
    function onUp() {
      if (!down) return;
      down = false;
      scroller!.classList.remove('is-dragging');
    }
    function onClickCapture(e: MouseEvent) {
      if (didMove) {
        e.stopPropagation();
        e.preventDefault();
        didMove = false;
      }
    }
    scroller.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    scroller.addEventListener('click', onClickCapture, true);
    return () => {
      scroller.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      scroller.removeEventListener('click', onClickCapture, true);
    };
  }, [filteredItems.length, visibleLanguages.length, parentCatalog, pinFirstCol, pinLastCol]);

  const handleRowReorder = (e: DataTableRowReorderEvent<CatalogItemRow[]>) => {
    onReorderRows(e.value);
  };

  // ─── Toolbar ────────────────────────────────────────────────────────────────
  // Sparkles fill-all is disabled when no item has any label value to translate from.
  const hasAnyTranslatable = useMemo(
    () => items.some((it) => ALL_LOCALES.some((l) => it.labelTranslations?.[l]?.trim())),
    [items],
  );

  const leftToolbar = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Button
        icon="pi pi-plus"
        label={t('catalogs.workbench.addItem')}
        size="small"
        onClick={onAddItem}
      />
      {parentCatalog && (
        <Dropdown
          value={parentFilter}
          options={[
            { label: t('catalogs.workbench.all'), value: null },
            ...parentItems.map((p) => ({ label: parentDisplay(p), value: p.id })),
          ]}
          onChange={(e) => onParentFilter((e.value as string | null) ?? null)}
          placeholder={t('catalogs.workbench.filterByParent')}
          showClear
          style={{ minWidth: 200, fontSize: 13 }}
        />
      )}
      <IconField iconPosition="left">
        <InputIcon className="pi pi-search" />
        <InputText
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t('catalogs.workbench.search')}
          style={{ width: 180, fontSize: 13 }}
        />
      </IconField>
      {!isManualOrder && (
        <Button
          icon="pi pi-sort-alt-slash"
          label={t('catalogs.workbench.clearSort')}
          size="small"
          text
          severity="secondary"
          onClick={resetSort}
          style={{ fontSize: 12 }}
        />
      )}
    </div>
  );

  const rightToolbar = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <MultiSelect
        value={visibleLanguages}
        options={visibleLanguageOptions}
        onChange={(e) => onVisibleLanguagesChange(e.value as Locale[])}
        optionLabel="label"
        optionValue="value"
        placeholder={t('catalogs.workbench.languages')}
        maxSelectedLabels={2}
        selectedItemsLabel={`{0} ${t('catalogs.workbench.languages').toLowerCase()}`}
        style={{ minWidth: 130, fontSize: 13 }}
        panelClassName="lang-multiselect-panel"
      />
      <span style={{ width: 1, height: 24, background: '#e5e7eb', margin: '0 2px' }} />
      <Button
        className="btn-ai"
        icon={aiBusyGlobal ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
        label={t('catalogs.workbench.aiFillAll')}
        size="small"
        disabled={aiBusyGlobal || !hasAnyTranslatable}
        onClick={onAiFillAll}
        tooltip={t('catalogs.workbench.aiFillAll')}
        tooltipOptions={{ position: 'bottom' }}
      />
      <Button
        icon="pi pi-language"
        label={t('catalogs.workbench.aiTranslateAll')}
        size="small"
        severity="help"
        outlined
        onClick={onAiTranslateAll}
        tooltip={t('catalogs.workbench.aiTranslateAll')}
        tooltipOptions={{ position: 'bottom' }}
      />
      <Button
        icon={aiBusySort ? 'pi pi-spin pi-spinner' : 'pi pi-sort-amount-down'}
        label={t('catalogs.workbench.aiSort')}
        size="small"
        severity="help"
        outlined
        disabled={aiBusySort}
        onClick={onAiSort}
        tooltip={t('catalogs.workbench.aiSort')}
        tooltipOptions={{ position: 'bottom' }}
      />
      <Button
        icon="pi pi-bolt"
        label={t('catalogs.workbench.aiSuggestItems')}
        size="small"
        severity="help"
        outlined
        onClick={onAiSuggest}
        tooltip={t('catalogs.workbench.aiSuggestItems')}
        tooltipOptions={{ position: 'bottom' }}
      />
    </div>
  );

  // ─── Render ─────────────────────────────────────────────────────────────────
  // i18n text for the per-row "generating translations" indicator is passed to
  // CSS via a custom property (PrimeReact memoizes body cells, so the indicator
  // is drawn with CSS keyed on .row-busy rather than re-rendered per cell).
  const areaStyle = {
    '--cw-generating': `"${t('catalogs.workbench.aiGenerating')}"`,
  } as CSSProperties;
  return (
    <div className="items-table-area" style={areaStyle}>
      {aiBusyGlobal && (
        <div className="items-busy-overlay">
          <ProgressSpinner style={{ width: 48, height: 48 }} strokeWidth="4" />
          <span className="busy-text">{t('catalogs.workbench.aiRunning')}</span>
        </div>
      )}
      <div className="items-toolbar">
        <div className="items-toolbar-start">{leftToolbar}</div>
        <div className="items-toolbar-end">{rightToolbar}</div>
      </div>

      {itemsLoading && items.length === 0 ? (
        <div
          style={{
            padding: '60px 20px',
            textAlign: 'center',
            color: '#6b7280',
            background: '#fff',
            border: '1px dashed #e5e7eb',
            borderRadius: 10,
          }}
        >
          <ProgressSpinner style={{ width: 32, height: 32 }} strokeWidth="3" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          style={{
            padding: '60px 20px',
            textAlign: 'center',
            color: '#6b7280',
            background: '#fff',
            border: '1px dashed #e5e7eb',
            borderRadius: 10,
          }}
        >
          <i
            className="pi pi-inbox"
            style={{ fontSize: 32, color: '#cbd5e1', display: 'block', marginBottom: 10 }}
          />
          <div style={{ fontSize: 14, fontWeight: 500, color: '#1f2937' }}>
            {items.length === 0
              ? t('catalogs.workbench.noItems')
              : t('catalogs.workbench.noResults')}
          </div>
        </div>
      ) : (
        <div className="items-table-wrapper" ref={wrapperRef}>
          <DataTable
            // Remount when the parent catalog's items finish loading so the
            // Parent column resolves ids → labels (PrimeReact caches body cells
            // by row identity and won't otherwise re-render them).
            key={`${catalog.id}:${parentItems.length}`}
            value={filteredItems}
            dataKey="id"
            className={`density-${density} catalog-items-table ${pinFirstCol ? 'pin-first' : ''} ${pinLastCol ? 'pin-last' : ''}`}
            rowClassName={(rowData: CatalogItemRow) => {
              if (aiBusyItemId === rowData.id) return 'row-busy-ai';
              if (savingItemId === rowData.id) return 'row-busy-save';
              return '';
            }}
            editMode="cell"
            stripedRows
            size={density === 'compact' ? 'small' : undefined}
            rowHover
            sortField={sortField || undefined}
            sortOrder={sortOrder || undefined}
            onSort={onSort}
            removableSort
            reorderableRows={isManualOrder}
            onRowReorder={handleRowReorder}
            tableStyle={{ minWidth: '100%' }}
          >
            {isManualOrder && (
              <Column
                rowReorder
                rowReorderIcon="pi pi-bars"
                className="col-reorder"
                headerClassName="col-reorder"
                bodyClassName="col-reorder"
                style={{ width: 38, minWidth: 38, textAlign: 'center' }}
                headerStyle={{ width: 38, minWidth: 38 }}
                header=""
              />
            )}
            <Column
              field="sortOrder"
              header="#"
              body={sortOrderBody}
              editor={sortOrderEditor}
              onCellEditComplete={onCellEditComplete}
              sortable
              className="col-sort-order"
              headerClassName="col-sort-order"
              bodyClassName="col-sort-order"
              style={{ width: 50, minWidth: 50, textAlign: 'center' }}
            />
            {showIds && (
              <Column
                field="id"
                header="ID"
                body={idBody}
                sortable
                style={{ width: 90, minWidth: 90 }}
              />
            )}
            <Column
              field="code"
              header={t('catalogs.workbench.code')}
              body={valueBody}
              editor={textEditor}
              onCellEditComplete={onCellEditComplete}
              sortable
              className="col-value"
              headerClassName="col-value"
              bodyClassName="col-value"
              style={{ width: 120, minWidth: 90 }}
            />
            {parentCatalog && (
              <Column
                field="parentItemId"
                header={
                  <span>
                    {t('catalogs.workbench.parent')}
                    <span
                      className="dim"
                      style={{ marginLeft: 6, fontSize: 11, fontWeight: 400 }}
                    >
                      ({parentCatalog.name ?? parentCatalog.code})
                    </span>
                  </span>
                }
                body={parentBody}
                editor={parentEditor}
                onCellEditComplete={onCellEditComplete}
                sortable
                sortField="parentItemId"
                style={{ width: 190, minWidth: 160 }}
              />
            )}
            {visibleLanguages.map((locale) => (
              <Column
                key={locale}
                field={`lang:${locale}`}
                className="col-lang"
                headerClassName="col-lang"
                bodyClassName="col-lang"
                header={
                  <span className="lang-header">
                    <span className="flag">{LOCALE_CONFIG[locale].flag}</span>
                    <span>{LOCALE_CONFIG[locale].label}</span>
                    <span className="lang-code">/{locale}</span>
                    {(missingByLang[locale] ?? 0) > 0 && (
                      <span className="missing-pill">{missingByLang[locale]}</span>
                    )}
                  </span>
                }
                body={langBody(locale)}
                editor={(opts) => <LangCellEditor options={opts} locale={locale} />}
                onCellEditComplete={onCellEditComplete}
                sortable
                sortField={`labelTranslations.${locale}`}
                style={{ minWidth: 80 }}
              />
            ))}
            <Column
              header=""
              body={actionsBody}
              className="col-actions"
              headerClassName="col-actions"
              bodyClassName="col-actions"
              style={{ width: 104, minWidth: 104 }}
              headerStyle={{ width: 104, minWidth: 104 }}
            />
          </DataTable>
        </div>
      )}
    </div>
  );
}
