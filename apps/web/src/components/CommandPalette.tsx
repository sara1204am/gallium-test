'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NAV_ITEMS } from '@/lib/nav';
import { useRecentItems, trackRecentItem } from '@/hooks/useRecentItems';
import { rankResults, scoreHit, type RankContext } from '@/lib/search/rank';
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
  reports: RecordItem[];
  offices: RecordItem[];
  users: RecordItem[];
}

interface SemanticHit {
  entityType: string;
  entityId: string;
  score: number;
  excerpt: string;
}

interface RenderEntry {
  domId: string;
  idx: number;
  href: string;
  name: string;
  sublabel?: string;
  module: string;
  visitedAt?: number;
  icon?: string;
}

function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

type RenderRow = Omit<RenderEntry, 'idx' | 'domId'>;

interface RenderSection {
  key: string;
  label: string;
  icon: string;
  color: string;
  entries: RenderEntry[];
  /** When set, render a "see all results" link to the entity's full list page. */
  seeAllHref?: string;
}

// Mirrors PER_TYPE_LIMIT in app/api/search/route.ts: when a group returns this
// many rows there are probably more, so we offer a "see all" link.
const RESULT_CAP = 3;

// List pages per entity. The DataBrowser on these reads `?_search=` from the URL
// (when syncUrl is on), so the link pre-fills the search; otherwise it just opens
// the list. Offices/forms may not pre-fill but still navigate.
const LIST_PATH: Record<string, string> = {
  beneficiaries: '/beneficiaries',
  documents: '/dms',
  forms: '/admin/form-engine/workbench',
  reports: '/reports/templates',
  offices: '/admin/offices',
  users: '/admin/users',
};

/** Read the (non-httpOnly) CSRF cookie for the semantic POST. */
function readCsrfToken(): string {
  const match = document.cookie.split('; ').find((c) => c.startsWith('ga10_csrf='));
  return match ? decodeURIComponent(match.slice('ga10_csrf='.length)) : '';
}

const EMPTY_RECORDS: RecordResults = {
  beneficiaries: [],
  documents: [],
  forms: [],
  reports: [],
  offices: [],
  users: [],
};
const MIN_QUERY_LEN = 2;

// Per-tab LRU memos (Phase 1). Live at module scope so they survive palette
// open/close within the same tab; cleared on close so scoped results never
// linger. Separate caches for the fast GET and the semantic POST.
const searchCache = new ClientSearchCache<RecordResults>(20, 30_000);
const semanticCache = new ClientSearchCache<RenderRow[]>(20, 30_000);

const DEFAULT_META = { icon: 'pi pi-compass', color: 'var(--color-primary)' };

const SECTION_META: Record<string, { icon: string; color: string }> = {
  recents: { icon: 'pi pi-clock', color: 'var(--color-muted)' },
  navigation: DEFAULT_META,
  beneficiaries: { icon: 'pi pi-users', color: '#2563eb' },
  documents: { icon: 'pi pi-file', color: '#7c3aed' },
  forms: { icon: 'pi pi-list', color: '#059669' },
  reports: { icon: 'pi pi-chart-bar', color: '#d97706' },
  offices: { icon: 'pi pi-building', color: '#0891b2' },
  users: { icon: 'pi pi-id-card', color: '#db2777' },
  semantic: { icon: 'pi pi-sparkles', color: 'var(--color-primary)' },
};

// A recent item's `module` records which section it came from (record group,
// navigation, or a semantic entityType). Normalize it to a section key so we can
// show a coloured badge ("which section is this?") on each recent row.
const MODULE_TO_SECTION: Record<string, string> = {
  navigation: 'navigation',
  beneficiaries: 'beneficiaries',
  beneficiary: 'beneficiaries',
  documents: 'documents',
  dms: 'documents',
  forms: 'forms',
  form_definition: 'forms',
  reports: 'reports',
  report: 'reports',
  reportTemplate: 'reports',
  offices: 'offices',
  office: 'offices',
  users: 'users',
  user: 'users',
};

// Section key → i18n label key for the badge text.
const SECTION_LABEL_KEY: Record<string, string> = {
  navigation: 'navigation',
  beneficiaries: 'groupBeneficiaries',
  documents: 'groupDocuments',
  forms: 'groupForms',
  reports: 'groupReports',
  offices: 'groupOffices',
  users: 'groupUsers',
};

// Map a semantic index hit to a navigable href. Only entity types with a stable
// id-based route are linkable; others are dropped (the index may hold types the
// palette can't route to).
function semanticHref(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case 'beneficiary':
      return `/beneficiaries/${entityId}`;
    case 'dms':
      return `/dms/${entityId}`;
    case 'reportTemplate':
    case 'report':
      return `/reports/designer/${entityId}`;
    case 'office':
      return `/admin/offices/${entityId}`;
    case 'user':
      return `/admin/users/${entityId}`;
    case 'form_definition':
      // entityId is the slug for forms (see indexer.ts).
      return `/admin/form-engine/editor/${entityId}`;
    default:
      return null;
  }
}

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

// Re-order server records by relevance WITHOUT dropping any. The server already
// did the relevance filtering (it may have matched on email/username, not the
// visible label), so the client must only rank — never hide a server result.
function rankRecords(items: RecordItem[], ctx: RankContext): RecordItem[] {
  return items
    .map((it, i) => ({ it, i, score: scoreHit({ name: it.label, href: it.href }, ctx) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.it);
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [records, setRecords] = useState<RecordResults>(EMPTY_RECORDS);
  const [semantic, setSemantic] = useState(false);
  const [semanticRows, setSemanticRows] = useState<RenderRow[]>([]);
  const [semanticDenied, setSemanticDenied] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [loading, setLoading] = useState(false);
  const debouncedQuery = useDebouncedValue(query, 200);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const t = useTranslations('commandPalette');
  const { items: recents, freq, remove: removeRecent } = useRecentItems();

  // Single source of truth for "what is being searched": entity scope + term.
  const parsed = useMemo(() => parseEntityFilter(debouncedQuery), [debouncedQuery]);
  const liveParsed = useMemo(() => parseEntityFilter(query), [query]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (e.shiftKey) {
          // ⌘⇧K toggles semantic mode (and opens the palette if closed).
          setSemantic((s) => !s);
          setOpen(true);
        } else {
          setOpen((prev) => !prev);
        }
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
      // NOTE: `semantic` is intentionally NOT reset here so ⌘⇧K can open the
      // palette directly into semantic mode. It is reset on close instead.
      setQuery('');
      setSelectedIndex(0);
      setRecords(EMPTY_RECORDS);
      setSemanticRows([]);
      setSemanticDenied(false);
      setSearchError(false);
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      // Drop cached scoped results + semantic mode when the palette closes.
      searchCache.clear();
      semanticCache.clear();
      setSemantic(false);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  // Fetch matches when the (de-prefixed) term ≥ 2 chars. Two modes:
  //  - quick (default): GET /api/search, grouped exact/prefix records.
  //  - semantic (opt-in): POST /api/search, embeddings-backed discovery.
  // Both serve from a client cache first and use an AbortController so a stale
  // response is never applied while the user keeps typing.
  useEffect(() => {
    setSearchError(false);
    const term = parsed.term.trim();
    if (term.length < MIN_QUERY_LEN) {
      setRecords(EMPTY_RECORDS);
      setSemanticRows([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    if (semantic) {
      const cacheKey = term.toLowerCase();
      const cached = semanticCache.get(cacheKey);
      if (cached) {
        setSemanticRows(cached);
        setLoading(false);
        return;
      }
      setLoading(true);
      fetch('/api/search', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrfToken() },
        body: JSON.stringify({ q: term }),
        signal: controller.signal,
      })
        .then(async (r) => {
          if (r.status === 403) {
            setSemanticDenied(true);
            setSemantic(false);
            return null;
          }
          if (!r.ok) throw new Error(`semantic search failed: ${r.status}`);
          return (await r.json()) as { results: SemanticHit[] };
        })
        .then((data) => {
          if (controller.signal.aborted || !data) {
            if (!controller.signal.aborted) setLoading(false);
            return;
          }
          const rows: RenderRow[] = data.results.flatMap((h) => {
            const href = semanticHref(h.entityType, h.entityId);
            if (!href) return [];
            return [
              {
                href,
                name: h.excerpt.trim() || h.entityId,
                sublabel: h.entityType,
                module: h.entityType,
              },
            ];
          });
          semanticCache.set(cacheKey, rows);
          setSemanticRows(rows);
          setLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setSemanticRows([]);
          setSearchError(true);
          setLoading(false);
        });
      return () => controller.abort();
    }

    const typesKey = parsed.types ? parsed.types.join(',') : 'all';
    const cacheKey = `${typesKey}:${term.toLowerCase()}`;
    const cached = searchCache.get(cacheKey);
    if (cached) {
      setRecords(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    const params = new URLSearchParams({ q: term });
    if (parsed.types) params.set('types', parsed.types.join(','));
    fetch(`/api/search?${params.toString()}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error(`search failed: ${r.status}`);
        return r.json() as Promise<RecordResults>;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        searchCache.set(cacheKey, data);
        setRecords(data);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRecords(EMPTY_RECORDS);
        setSearchError(true);
        setLoading(false);
      });
    return () => controller.abort();
  }, [parsed, semantic]);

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
    const push = (
      key: string,
      label: string,
      rows: Omit<RenderEntry, 'idx' | 'domId'>[],
      seeAllHref?: string,
    ) => {
      if (rows.length === 0) return;
      const meta = SECTION_META[key] ?? DEFAULT_META;
      result.push({
        key,
        label,
        icon: meta.icon,
        color: meta.color,
        entries: rows.map((r) => ({ ...r, idx: idx++, domId: `cp-item-${key}-${r.href}` })),
        seeAllHref,
      });
    };

    // Semantic mode replaces the grouped record view with a single ranked list
    // of embeddings hits (already routed/de-duplicated by the fetch effect).
    if (semantic) {
      push('semantic', t('semanticResults'), semanticRows);
      return result;
    }

    // Recents + quick-access only make sense with no term and no entity filter.
    if (!entityFilterActive && termEmpty) {
      push(
        'recents',
        t('recents'),
        recents.map((r) => ({ href: r.href, name: r.label, module: r.module, visitedAt: r.visitedAt })),
      );
    }

    if (!entityFilterActive) {
      const nav = rankResults(NAV_ITEMS, rankCtx);
      push(
        'navigation',
        termEmpty ? t('quickAccess') : t('navigation'),
        nav.map((n) => ({
          href: n.href,
          name: n.name,
          sublabel: n.description,
          module: 'navigation',
          icon: n.icon,
        })),
      );
    }

    const recordGroups: Array<[SearchEntityType, string, RecordItem[]]> = [
      ['beneficiaries', t('groupBeneficiaries'), records.beneficiaries],
      ['documents', t('groupDocuments'), records.documents],
      ['forms', t('groupForms'), records.forms],
      ['reports', t('groupReports'), records.reports],
      ['offices', t('groupOffices'), records.offices],
      ['users', t('groupUsers'), records.users],
    ];
    const listTerm = parsed.term.trim();
    for (const [type, label, items] of recordGroups) {
      if (!showFor(type)) continue;
      // Offer "see all" when the group is at the cap (there are likely more) and
      // we have a list page for it.
      const seeAllHref =
        items.length >= RESULT_CAP && LIST_PATH[type]
          ? `${LIST_PATH[type]}?_search=${encodeURIComponent(listTerm)}`
          : undefined;
      push(
        type,
        label,
        rankRecords(items, rankCtx).map((it) => ({
          href: it.href,
          name: it.label,
          sublabel: it.sublabel,
          module: type,
        })),
        seeAllHref,
      );
    }

    return result;
  }, [semantic, semanticRows, entityFilterActive, termEmpty, recents, records, rankCtx, showFor, t]);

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

  // Plain navigation (no recent tracking) — used by the "see all" links.
  const goTo = useCallback(
    (href: string) => {
      router.push(href);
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
  const showError = !showLoader && searchError;
  const showNoMatches =
    !showLoader && !showError && flat.length === 0 && parsed.term.trim().length >= MIN_QUERY_LEN;
  const showFilterHint = !showLoader && entityFilterActive && parsed.term.trim().length < MIN_QUERY_LEN;

  function renderRow(entry: RenderEntry, color: string, icon: string, isRecent: boolean = false) {
    const active = entry.idx === selectedIndex;
    const itemIcon = entry.icon || icon;
    // Badge (recents only): which section this item belongs to.
    const section = MODULE_TO_SECTION[entry.module] ?? entry.module;
    const badgeColor = SECTION_META[section]?.color ?? DEFAULT_META.color;
    const labelKey = SECTION_LABEL_KEY[section];
    const badgeLabel = labelKey ? t(labelKey) : section;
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
          onMouseEnter={() => setSelectedIndex(entry.idx)}
          tabIndex={-1}
        >
          <div style={{ ...styles.itemIconWrap, color: color }}>
            <i className={itemIcon} aria-hidden="true" />
          </div>
          <div style={styles.itemContent}>
            <span style={styles.itemName}>{highlight(entry.name, parsed.term)}</span>
            {entry.sublabel && <span style={styles.itemDesc}>{entry.sublabel}</span>}
            {isRecent && entry.visitedAt && (
              <span style={styles.itemTime}>{formatRelativeTime(entry.visitedAt)}</span>
            )}
          </div>
          <div style={styles.itemActions}>
            {isRecent && (
              <span
                style={{
                  ...styles.badge,
                  color: badgeColor,
                  borderColor: `color-mix(in srgb, ${badgeColor} 35%, transparent)`,
                  background: `color-mix(in srgb, ${badgeColor} 12%, transparent)`,
                }}
              >
                {badgeLabel}
              </span>
            )}
            <span style={styles.enterHint} aria-hidden="true">↵</span>
            {isRecent && (
              <div
                style={styles.removeBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  removeRecent(entry.href);
                }}
                title="Eliminar"
              >
                <i className="pi pi-times" aria-hidden="true" />
              </div>
            )}
          </div>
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
          <button
            type="button"
            style={{ ...styles.semBtn, ...(semantic ? styles.semBtnOn : {}) }}
            onClick={() => {
              setSemanticDenied(false);
              setSemantic((s) => !s);
              inputRef.current?.focus();
            }}
            aria-pressed={semantic}
            aria-label={t('semanticToggle')}
            title={`${t('semanticToggle')} (⌘⇧K)`}
          >
            <i className="pi pi-sparkles" aria-hidden="true" /> {t('semanticLabel')}
          </button>
        </div>
        <div id="cp-list" ref={listRef} style={styles.list}>
          {showLoader && (
            <p style={styles.empty} role="status" aria-live="polite">
              {t('loading')}
            </p>
          )}
          {semanticDenied && (
            <p style={styles.empty} role="status" aria-live="polite">
              {t('semanticDenied')}
            </p>
          )}
          {showError && (
            <p style={{ ...styles.empty, color: '#dc2626' }} role="alert" aria-live="assertive">
              {t('error')}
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
                  {section.entries.map((entry) => renderRow(entry, section.color, section.icon, section.key === 'recents'))}
                </ul>
                {section.seeAllHref && (
                  <button
                    type="button"
                    style={styles.seeAll}
                    onClick={() => section.seeAllHref && goTo(section.seeAllHref)}
                  >
                    {t('seeAll')} <span aria-hidden="true">→</span>
                  </button>
                )}
              </section>
            ))}
        </div>
        <div style={styles.footer}>
          <span style={styles.hint}>{t('hintNavigate')}</span>
          <span style={styles.hint}>{t('hintOpen')}</span>
          <span style={styles.hint}>{t('hintClose')}</span>
          <span style={styles.hint}>{t('hintSemantic')}</span>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  backdrop: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '15vh' },
  dialog: { width: '100%', maxWidth: 600, background: 'var(--color-bg)', borderRadius: '12px', boxShadow: '0 24px 64px rgba(0,0,0,0.35)', overflow: 'hidden', border: '1px solid var(--color-border)' },
  inputRow: { display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderBottom: '1px solid var(--color-border)' },
  chip: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 13, fontWeight: 500, textTransform: 'uppercase', color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)', borderRadius: '6px', padding: '2px 6px', cursor: 'pointer' },
  chipX: { fontSize: 14, lineHeight: 1 },
  input: { flex: 1, padding: '12px 4px', fontSize: 16, border: 'none', outline: 'none', background: 'var(--color-bg)', color: 'var(--color-fg)', boxSizing: 'border-box' },
  semBtn: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', background: 'transparent', border: '1px solid var(--color-border)', borderRadius: '6px', padding: '4px 8px', cursor: 'pointer', transition: 'all 0.1s ease' },
  semBtnOn: { color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' },
  list: { padding: '8px 0', maxHeight: 400, overflowY: 'auto' },
  group: { listStyle: 'none', margin: 0, padding: '0 8px' },
  groupHeader: { fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', padding: '12px 8px 4px 8px', margin: 0 },
  seeAll: { display: 'inline-flex', alignItems: 'center', gap: 6, background: 'transparent', border: 'none', color: 'var(--color-primary)', fontSize: 12, fontWeight: 500, cursor: 'pointer', padding: '4px 16px 6px 16px' },
  badge: { fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.3, border: '1px solid transparent', borderRadius: '4px', padding: '1px 6px', whiteSpace: 'nowrap' },
  item: { padding: '2px 0' },
  itemBtn: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'transparent', border: 'none', borderRadius: '8px', padding: '8px 10px', cursor: 'pointer', textAlign: 'left' },
  itemBtnActive: { background: 'color-mix(in srgb, var(--color-fg) 6%, transparent)' },
  itemIconWrap: { width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 14 },
  itemContent: { display: 'flex', alignItems: 'center', gap: 12, flex: 1, overflow: 'hidden' },
  itemName: { fontWeight: 400, fontSize: 14, color: 'var(--color-fg)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  itemDesc: { fontSize: 13, color: 'var(--color-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginLeft: 'auto' },
  itemTime: { fontSize: 12, color: 'var(--color-muted)', whiteSpace: 'nowrap', opacity: 0.7, paddingLeft: 8, fontVariantNumeric: 'tabular-nums' },
  itemActions: { display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8 },
  enterHint: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, fontSize: 16, color: 'var(--color-muted)', opacity: 0.6 },
  removeBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: '4px', background: 'transparent', color: 'var(--color-muted)', fontSize: 12, cursor: 'pointer' },
  empty: { padding: '16px', color: 'var(--color-muted)', fontSize: 13, margin: 0, textAlign: 'center' },
  footer: { display: 'flex', gap: 16, padding: '8px 16px', borderTop: '1px solid var(--color-border)', background: 'color-mix(in srgb, var(--color-bg) 80%, transparent)' },
  hint: { fontSize: 11, color: 'var(--color-muted)' },
};
