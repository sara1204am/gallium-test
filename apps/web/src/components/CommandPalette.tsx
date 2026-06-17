'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NAVIGATION_ITEMS } from './CommandPalette/navigation-items';
import { useRecentItems, trackRecentItem } from '@/hooks/useRecentItems';
import { rankResults, type RankContext } from '@/lib/search/rank';
import { ClientSearchCache } from '@/lib/search/client-cache';
import { parseEntityFilter, type SearchEntityType } from '@/lib/search/entity-filter';

function useDebouncedValue<T>(value: T, delay: number = 200): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

interface RecordItem {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
}

interface RecordResults {
  beneficiaries: RecordItem[];
  documents: RecordItem[];
  forms: RecordItem[];
}

interface RenderEntry {
  domId: string;
  idx: number;
  href: string;
  name: string;
  sublabel?: string;
  module: string;
}

interface RenderSection {
  key: string;
  label: string;
  icon: string;
  color: string;
  entries: RenderEntry[];
}

const EMPTY_RECORDS: RecordResults = { beneficiaries: [], documents: [], forms: [] };
const MIN_QUERY_LEN = 2;

// Per-tab LRU memo of GET responses (Phase 1). Lives at module scope so it
// survives palette open/close within the same tab; cleared on close so scoped
// results never linger.
const searchCache = new ClientSearchCache<RecordResults>(20, 30_000);

const DEFAULT_META = { icon: 'pi pi-compass', color: 'var(--color-primary)' };

const SECTION_META: Record<string, { icon: string; color: string }> = {
  recents: { icon: 'pi pi-clock', color: 'var(--color-muted)' },
  navigation: DEFAULT_META,
  beneficiaries: { icon: 'pi pi-users', color: '#2563eb' },
  documents: { icon: 'pi pi-file', color: '#7c3aed' },
  forms: { icon: 'pi pi-list', color: '#059669' },
};

// Highlight every occurrence of `term` inside `text`. The term is regex-escaped
// so user input can never break the matcher (or inject markup — React escapes).
function highlight(text: string, term: string): React.ReactNode {
  const q = term.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'));
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} style={styles.mark}>
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function rankRecords(items: RecordItem[], ctx: RankContext): RecordItem[] {
  return rankResults(
    items.map((it) => ({ ...it, name: it.label })),
    ctx,
  );
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [records, setRecords] = useState<RecordResults>(EMPTY_RECORDS);
  const [loading, setLoading] = useState(false);
  const debouncedQuery = useDebouncedValue(query, 200);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const t = useTranslations('commandPalette');
  const { items: recents, freq } = useRecentItems();

  // Single source of truth for "what is being searched": entity scope + term.
  const parsed = useMemo(() => parseEntityFilter(debouncedQuery), [debouncedQuery]);
  const liveParsed = useMemo(() => parseEntityFilter(query), [query]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === 'Escape') setOpen(false);
    }
    function onOpen() {
      setOpen(true);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('commandpalette:open', onOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('commandpalette:open', onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setRecords(EMPTY_RECORDS);
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      // Drop cached scoped results when the palette closes.
      searchCache.clear();
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  // Fetch record matches when the (de-prefixed) term ≥ 2 chars. Serves from the
  // client cache first; otherwise fetches with an AbortController so a stale
  // response is never applied while the user keeps typing.
  useEffect(() => {
    const term = parsed.term.trim();
    if (term.length < MIN_QUERY_LEN) {
      setRecords(EMPTY_RECORDS);
      setLoading(false);
      return;
    }

    const typesKey = parsed.types ? parsed.types.join(',') : 'all';
    const cacheKey = `${typesKey}:${term.toLowerCase()}`;
    const cached = searchCache.get(cacheKey);
    if (cached) {
      setRecords(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ q: term });
    if (parsed.types) params.set('types', parsed.types.join(','));
    fetch(`/api/search?${params.toString()}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<RecordResults>) : EMPTY_RECORDS))
      .then((data) => {
        if (controller.signal.aborted) return;
        searchCache.set(cacheKey, data);
        setRecords(data);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRecords(EMPTY_RECORDS);
        setLoading(false);
      });
    return () => controller.abort();
  }, [parsed]);

  const recentsSet = useMemo(() => new Set(recents.map((r) => r.href)), [recents]);
  const rankCtx: RankContext = useMemo(
    () => ({ q: parsed.term, recents: recentsSet, freq }),
    [parsed.term, recentsSet, freq],
  );

  const entityFilterActive = parsed.types !== null;
  const termEmpty = parsed.term.trim() === '';

  const showFor = useCallback(
    (type: SearchEntityType) => !entityFilterActive || parsed.types?.includes(type),
    [entityFilterActive, parsed.types],
  );

  // Build the visible, ranked sections in display + keyboard-traversal order,
  // assigning each entry its global index so ↑/↓ stay linear across sections.
  const sections: RenderSection[] = useMemo(() => {
    const result: RenderSection[] = [];
    let idx = 0;
    const push = (key: string, label: string, rows: Omit<RenderEntry, 'idx' | 'domId'>[]) => {
      if (rows.length === 0) return;
      const meta = SECTION_META[key] ?? DEFAULT_META;
      result.push({
        key,
        label,
        icon: meta.icon,
        color: meta.color,
        entries: rows.map((r) => ({ ...r, idx: idx++, domId: `cp-item-${key}-${r.href}` })),
      });
    };

    // Recents + quick-access only make sense with no term and no entity filter.
    if (!entityFilterActive && termEmpty) {
      push(
        'recents',
        t('recents'),
        recents.map((r) => ({ href: r.href, name: r.label, module: r.module })),
      );
    }

    if (!entityFilterActive) {
      const nav = rankResults(NAVIGATION_ITEMS, rankCtx);
      push(
        'navigation',
        termEmpty ? t('quickAccess') : t('navigation'),
        nav.map((n) => ({
          href: n.href,
          name: n.name,
          sublabel: n.description,
          module: 'navigation',
        })),
      );
    }

    const recordGroups: Array<[SearchEntityType, string, RecordItem[]]> = [
      ['beneficiaries', t('groupBeneficiaries'), records.beneficiaries],
      ['documents', t('groupDocuments'), records.documents],
      ['forms', t('groupForms'), records.forms],
    ];
    for (const [type, label, items] of recordGroups) {
      if (!showFor(type)) continue;
      push(
        type,
        label,
        rankRecords(items, rankCtx).map((it) => ({
          href: it.href,
          name: it.label,
          sublabel: it.sublabel,
          module: type,
        })),
      );
    }

    return result;
  }, [entityFilterActive, termEmpty, recents, records, rankCtx, showFor, t]);

  const flat: RenderEntry[] = useMemo(() => sections.flatMap((s) => s.entries), [sections]);

  useEffect(() => {
    if (selectedIndex >= flat.length) setSelectedIndex(0);
  }, [flat.length, selectedIndex]);

  const navigate = useCallback(
    (entry: RenderEntry) => {
      trackRecentItem({ href: entry.href, label: entry.name, module: entry.module });
      router.push(entry.href);
      setOpen(false);
    },
    [router],
  );

  const clearFilter = useCallback(() => {
    setQuery(liveParsed.term);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [liveParsed.term]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // ⌫ on an empty term (only the prefix left) clears the entity filter.
    if (e.key === 'Backspace' && liveParsed.types && liveParsed.term === '') {
      e.preventDefault();
      clearFilter();
      return;
    }
    if (flat.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % flat.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + flat.length) % flat.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = flat[selectedIndex];
      if (selected) navigate(selected);
    }
  }

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const activeItem = list.querySelector('[aria-selected="true"]') as HTMLElement | null;
    activeItem?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  if (!open) return null;

  const activeDomId = flat[selectedIndex]?.domId;
  const liveTerm = liveParsed.term.trim();
  // Loader covers both the debounce gap and the in-flight fetch.
  const debouncePending = liveTerm.length >= MIN_QUERY_LEN && query !== debouncedQuery;
  const showLoader = loading || debouncePending;
  const showNoMatches = !showLoader && flat.length === 0 && parsed.term.trim().length >= MIN_QUERY_LEN;
  const showFilterHint = !showLoader && entityFilterActive && parsed.term.trim().length < MIN_QUERY_LEN;

  function renderRow(entry: RenderEntry, color: string) {
    const active = entry.idx === selectedIndex;
    return (
      <li
        key={entry.domId}
        id={entry.domId}
        style={styles.item}
        role="option"
        aria-selected={active}
        tabIndex={-1}
      >
        <button
          type="button"
          style={{ ...styles.itemBtn, ...(active ? styles.itemBtnActive : {}) }}
          onClick={() => navigate(entry)}
          tabIndex={-1}
        >
          <span style={{ ...styles.dot, background: color }} aria-hidden="true" />
          <span style={styles.itemName}>{highlight(entry.name, parsed.term)}</span>
          {entry.sublabel && <span style={styles.itemDesc}>{entry.sublabel}</span>}
          <span style={styles.itemHref}>{entry.href}</span>
        </button>
      </li>
    );
  }

  return (
    <div style={styles.backdrop} onClick={() => setOpen(false)}>
      <div
        style={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={t('label')}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={styles.inputRow}>
          {liveParsed.prefix && (
            <button type="button" style={styles.chip} onClick={clearFilter} aria-label={t('clearFilter')}>
              {liveParsed.prefix}: <span style={styles.chipX} aria-hidden="true">×</span>
            </button>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={t('placeholder')}
            style={styles.input}
            aria-label={t('searchLabel')}
            aria-activedescendant={activeDomId}
            role="combobox"
            aria-expanded={open}
            aria-controls="cp-list"
          />
        </div>
        <div id="cp-list" ref={listRef} style={styles.list}>
          {showLoader && (
            <p style={styles.empty} role="status" aria-live="polite">
              {t('loading')}
            </p>
          )}
          {showFilterHint && <p style={styles.empty}>{t('filterHint')}</p>}
          {showNoMatches && <p style={styles.empty}>{t('noMatches')}</p>}

          {!showLoader &&
            sections.map((section) => (
              <section key={section.key} aria-labelledby={`cp-group-${section.key}`}>
                <h3 id={`cp-group-${section.key}`} style={styles.groupHeader}>
                  <i className={section.icon} style={{ color: section.color }} aria-hidden="true" />{' '}
                  {section.label}
                </h3>
                <ul style={styles.group} role="listbox" aria-label={section.label}>
                  {section.entries.map((entry) => renderRow(entry, section.color))}
                </ul>
              </section>
            ))}
        </div>
        <div style={styles.footer}>
          <span style={styles.hint}>{t('hintNavigate')}</span>
          <span style={styles.hint}>{t('hintOpen')}</span>
          <span style={styles.hint}>{t('hintClose')}</span>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  backdrop: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '15vh' },
  dialog: { width: '100%', maxWidth: 560, background: 'var(--color-bg)', borderRadius: 'var(--radius)', boxShadow: '0 24px 64px rgba(0,0,0,0.35)', overflow: 'hidden', border: '1px solid var(--color-border)' },
  inputRow: { display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', borderBottom: '1px solid var(--color-border)' },
  chip: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 13, fontWeight: 600, textTransform: 'uppercase', color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)', borderRadius: 'var(--radius)', padding: '2px 8px', cursor: 'pointer' },
  chipX: { fontSize: 14, lineHeight: 1 },
  input: { flex: 1, padding: '14px 4px', fontSize: 16, border: 'none', outline: 'none', background: 'var(--color-bg)', color: 'var(--color-fg)', boxSizing: 'border-box' },
  list: { padding: '6px 0', maxHeight: 420, overflowY: 'auto' },
  group: { listStyle: 'none', margin: 0, padding: 0 },
  groupHeader: { fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-muted)', padding: '8px 16px 4px 16px', margin: 0 },
  item: { padding: '0 6px' },
  itemBtn: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '10px 10px', cursor: 'pointer', textAlign: 'left' },
  itemBtnActive: { background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' },
  dot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
  itemName: { fontWeight: 600, fontSize: 14, color: 'var(--color-fg)', minWidth: 80 },
  itemDesc: { flex: 1, fontSize: 13, color: 'var(--color-muted)' },
  itemHref: { fontSize: 12, color: 'var(--color-muted)', fontFamily: 'monospace' },
  mark: { background: 'color-mix(in srgb, var(--color-primary) 28%, transparent)', color: 'inherit', borderRadius: 2, padding: '0 1px' },
  empty: { padding: '12px 16px', color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  footer: { display: 'flex', gap: 16, padding: '8px 16px', borderTop: '1px solid var(--color-border)', background: 'color-mix(in srgb, var(--color-bg) 80%, transparent)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
};
