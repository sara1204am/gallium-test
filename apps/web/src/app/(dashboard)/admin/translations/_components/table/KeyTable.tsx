'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { KeyPathDisplay, StatusTag, Icon, IconBtn } from '../ui';
import type { StatusTagValue } from '../ui';
import { ValueCell } from './ValueCell';
import { MultiSelectToolbar } from './MultiSelectToolbar';
import { MobileKeyCards } from './MobileKeyCards';
import { RowActionsMenu } from './RowActionsMenu';
import { EmptyState } from '../empty-states/EmptyState';

const COLS = `34px minmax(220px, 1.4fr) 110px repeat(3, minmax(150px, 1fr)) 96px 40px`;

/**
 * Pixel-perfect key table matching the v2 ref
 * (`tmp/translations_editor_v2/app/root.jsx` lines 142-198 + KeyRow 200-222).
 * Custom CSS grid (not PrimeReact DataTable) so the row layout, sticky
 * header, and pinned footer match the prototype exactly. Server-side
 * `listKeys` fetch still drives the page (lazy paging preserved for the
 * "Showing 1–N of {total}" footer + chevron pager).
 *
 * The actions column is a single kebab (`RowActionsMenu`) at 40px, not the
 * previous 3-button row (96px). The code column is a plain mono span
 * (no copy button) at 110px, matching `root.jsx:212`.
 */
export interface KeyTableProps {
  onEdit: (id: string) => void;
  onDelete: (key: ApiKey) => void;
  onHistory: (id: string) => void;
  onSelectionChange?: (selected: ApiKey[]) => void;
  languages: Array<{ code: string; name: string; flag: string | null }>;
  onBatchReady?: (batchId: string) => void;
}

export function KeyTable({
  onEdit,
  onDelete,
  onHistory,
  onSelectionChange,
  languages,
  onBatchReady,
}: KeyTableProps) {
  const sp = useSearchParams();
  const t = useTranslations('translationManager.table');
  const tAria = useTranslations('translationManager.shell.aria');

  const [rows, setRows] = useState<ApiKey[]>([]);
  const [total, setTotal] = useState(0);
  // Start in the loading state so the skeleton shows on first paint instead of
  // briefly flashing the empty state before the initial fetch resolves.
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize] = useState(100);
  const [selected, setSelected] = useState<ApiKey[]>([]);

  // URL params drive the table filter.
  const search = sp.get('search') ?? undefined;
  const status = sp.get('status') ?? undefined;
  const needsReview = sp.get('needsReview') === '1' ? true : undefined;

  const fetchPage = useCallback(
    async (pageIdx: number, size: number) => {
      setLoading(true);
      try {
        const res = await listKeys({
          page: pageIdx + 1,
          pageSize: size,
          search: search || undefined,
          status:
            status && status !== 'all'
              ? (status as 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned')
              : undefined,
          needsReview,
        });
        setRows(res.keys);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    },
    [search, status, needsReview],
  );

  useEffect(() => {
    void fetchPage(page, pageSize);
  }, [fetchPage, page, pageSize]);

  // Reset to first page when filters change.
  useEffect(() => {
    setPage(0);
  }, [search, status, needsReview]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allSel = rows.length > 0 && rows.every((r) => selected.some((x) => x.id === r.id));

  const toggleAll = useCallback(() => {
    if (allSel) setSelected([]);
    else setSelected([...rows]);
  }, [allSel, rows]);

  const toggleSel = useCallback(
    (id: string) => {
      setSelected((cur) => {
        if (cur.some((x) => x.id === id)) return cur.filter((x) => x.id !== id);
        const found = rows.find((r) => r.id === id);
        return found ? [...cur, found] : cur;
      });
    },
    [rows],
  );

  useEffect(() => {
    onSelectionChange?.(selected);
  }, [selected, onSelectionChange]);

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      {/* Mobile (≤767px): compact card list */}
      <div
        className="tm-table-mobile-cards tm-mobile-only"
        style={{ flexDirection: 'column', width: '100%' }}
      >
        <MobileKeyCards
          rows={rows}
          languages={languages}
          onEdit={onEdit}
          onHistory={onHistory}
          onDelete={onDelete}
          loading={loading}
          emptyMessage={t('emptyMessage')}
        />
      </div>

      {/* Desktop: CSS grid + sticky header + pinned footer */}
      <div
        className="tm-table-desktop"
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="tm-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          <div style={{ minWidth: 900 }}>
            {/* Header — sticky top:0 z:3 (root.jsx:173) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: COLS,
                alignItems: 'center',
                gap: 14,
                padding: '11px 18px',
                borderBottom: '1px solid var(--tm-border)',
                background: 'var(--tm-surface-2)',
                position: 'sticky',
                top: 0,
                zIndex: 3,
              }}
            >
              <Checkbox checked={allSel} onChange={toggleAll} />
              {(['Key path', 'Code', 'English (base)', 'Español', 'Français', 'Status', ''] as const).map((h, i) => (
                <span
                  key={i}
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: 'var(--tm-text-3)',
                  }}
                >
                  {h}
                </span>
              ))}
            </div>

            {/* Loading skeleton — grid-aligned to the header columns (COLS) so
                the placeholder rows line up under each heading. */}
            {loading && rows.length === 0 ? (
              <div aria-busy="true" aria-live="polite">
                {Array.from({ length: 8 }).map((_, i) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <div
                    key={i}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: COLS,
                      alignItems: 'center',
                      gap: 14,
                      padding: '15px 18px',
                      borderBottom: '1px solid var(--tm-border-light)',
                    }}
                  >
                    <div className="tm-skeleton" style={{ width: 18, height: 18, borderRadius: 5 }} />
                    <div className="tm-skeleton" style={{ width: `${68 - (i % 3) * 12}%`, height: 14 }} />
                    <div className="tm-skeleton" style={{ width: '70%', height: 12 }} />
                    <div className="tm-skeleton" style={{ width: '85%', height: 14 }} />
                    <div className="tm-skeleton" style={{ width: '80%', height: 14 }} />
                    <div className="tm-skeleton" style={{ width: '85%', height: 14 }} />
                    <div className="tm-skeleton" style={{ width: 64, height: 18, borderRadius: 9 }} />
                    <div />
                  </div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div style={{ padding: '40px 20px' }}>
                <EmptyState
                  icon="search"
                  title={t('emptyMessage')}
                  message={t('emptyMessageBody')}
                />
              </div>
            ) : (
              rows.map((k) => (
                <KeyRow
                  key={k.id}
                  k={k}
                  sel={selected.some((x) => x.id === k.id)}
                  onSelect={() => toggleSel(k.id)}
                  onOpen={() => onEdit(k.id)}
                  onDelete={() => onDelete(k)}
                  onHistory={() => onHistory(k.id)}
                />
              ))
            )}
          </div>
        </div>

        {/* Footer — pinned below the scroll area (root.jsx:186-195) */}
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '11px 18px',
            borderTop: '1px solid var(--tm-border)',
            background: 'var(--tm-surface)',
            fontSize: 12.5,
            color: 'var(--tm-text-3)',
          }}
        >
          <span>
            {t('showing')}{' '}
            <b style={{ color: 'var(--tm-text-2)' }}>
              {total === 0 ? '0' : `${page * pageSize + 1}–${Math.min(total, (page + 1) * pageSize)}`}
            </b>{' '}
            {t('of')} <b style={{ color: 'var(--tm-text-2)' }}>{total}</b> {t('keys')}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <IconBtn
              name="chevronLeft"
              size={16}
              color="var(--tm-text-2)"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              title="Previous"
              aria-label={tAria('previous')}
            />
            <span style={{ padding: '0 8px', fontWeight: 600, color: 'var(--tm-text-2)' }}>
              {page + 1}
            </span>
            <span style={{ color: 'var(--tm-text-3)' }}>/ {totalPages}</span>
            <IconBtn
              name="chevronRight"
              size={16}
              color="var(--tm-text-2)"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              title="Next"
              aria-label={tAria('next')}
            />
          </div>
        </div>
      </div>

      <MultiSelectToolbar
        selected={selected}
        onClear={() => setSelected([])}
        onRefresh={() => void fetchPage(page, pageSize)}
        languages={languages}
        onBatchReady={onBatchReady}
      />
    </div>
  );
}

function KeyRow({
  k,
  sel,
  onSelect,
  onOpen,
  onDelete,
  onHistory,
}: {
  k: ApiKey;
  sel: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onDelete: () => void;
  onHistory: () => void;
}) {
  const [hover, setHover] = useState(false);
  const t = useTranslations('translationManager.table');
  return (
    <div
      data-testid={`tm-key-row-${k.id}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onOpen}
      style={{
        display: 'grid',
        gridTemplateColumns: COLS,
        alignItems: 'center',
        gap: 14,
        padding: 'var(--tm-row-py, 13px) 18px',
        borderBottom: '1px solid var(--tm-border-light)',
        background: sel
          ? 'var(--tm-accent-tint)'
          : hover
            ? 'var(--tm-surface-2)'
            : 'transparent',
        cursor: 'pointer',
        transition: 'background .1s',
      }}
    >
      <div onClick={(e) => e.stopPropagation()}>
        <Checkbox checked={sel} onChange={onSelect} />
      </div>
      <div style={{ minWidth: 0 }}>
        <KeyPathDisplay keyPath={k.keyPath} />
      </div>
      <span
        className="mono"
        title={k.code}
        style={{
          fontSize: 11,
          color: 'var(--tm-text-3)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {k.code}
      </span>
      <ValueCell val={k.values.en} />
      <ValueCell val={k.values.es} />
      <ValueCell val={k.values.fr} />
      <StatusTag status={k.status as StatusTagValue} small />
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ opacity: hover ? 1 : 0.35, transition: 'opacity .12s' }}
        title={t('actionActions')}
      >
        <RowActionsMenu row={k} onEdit={onOpen} onHistory={onHistory} onDelete={onDelete} />
      </div>
    </div>
  );
}

function Checkbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: custom checkbox rendering an Icon child; native <input type="checkbox"> cannot contain child content or this styling
    <button
      type="button"
      className="tm-reset-btn tm-focusable"
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      aria-checked={checked}
      role="checkbox"
      style={{
        width: 18,
        height: 18,
        borderRadius: 5,
        border: `1.6px solid ${checked ? 'var(--tm-accent)' : 'var(--tm-border)'}`,
        background: checked ? 'var(--tm-accent)' : 'var(--tm-surface)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        transition: 'all .12s',
        padding: 0,
        cursor: 'pointer',
      }}
    >
      {checked && <Icon name="check" size={13} strokeWidth={3} color="#fff" />}
    </button>
  );
}
