'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NAVIGATION_ITEMS, type NavigationItem } from './CommandPalette/navigation-items';

function useDebouncedValue<T>(value: T, delay: number = 200): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

function scoreMatch(name: string, keywords: string[], query: string): number {
  const q = query.toLowerCase();
  if (name.toLowerCase().startsWith(q)) return 3;
  if (name.toLowerCase().includes(q)) return 2;
  if (keywords.some((k) => k.includes(q))) return 1;
  return 0;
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

type GroupKind = 'navigation' | 'beneficiaries' | 'documents' | 'forms';

interface FlatEntry {
  domId: string;
  group: GroupKind;
  href: string;
  name: string;
  description?: string;
}

interface NavScored extends NavigationItem {
  score: number;
}

const EMPTY_RECORDS: RecordResults = { beneficiaries: [], documents: [], forms: [] };

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [records, setRecords] = useState<RecordResults>(EMPTY_RECORDS);
  const debouncedQuery = useDebouncedValue(query, 200);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const t = useTranslations('commandPalette');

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
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  // Fetch record matches when query ≥ 2 chars. Aborts in-flight requests when
  // the user keeps typing so we never apply a stale response.
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2) {
      setRecords(EMPTY_RECORDS);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(q)}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<RecordResults>) : EMPTY_RECORDS))
      .then((data) => {
        if (!controller.signal.aborted) setRecords(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecords(EMPTY_RECORDS);
      });
    return () => controller.abort();
  }, [debouncedQuery]);

  // Build the visible navigation list (scored if the user has typed anything).
  const navResults: NavScored[] = useMemo(() => {
    const q = debouncedQuery.trim();
    if (!q) return NAVIGATION_ITEMS.map((n) => ({ ...n, score: 1 }));
    return NAVIGATION_ITEMS
      .map((n) => ({ ...n, score: scoreMatch(n.name, n.keywords, q) }))
      .filter((n) => n.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [debouncedQuery]);

  // Flatten everything into one keyboard-traversal list so ↑/↓ remain linear
  // across both sections. The DOM ids are unique-by-group to match
  // aria-activedescendant.
  const flat: FlatEntry[] = useMemo(() => {
    const entries: FlatEntry[] = [];
    for (const n of navResults) {
      entries.push({
        domId: `cp-item-${n.id}`,
        group: 'navigation',
        href: n.href,
        name: n.name,
        description: n.description,
      });
    }
    const recordGroups: Array<[GroupKind, RecordItem[]]> = [
      ['beneficiaries', records.beneficiaries],
      ['documents', records.documents],
      ['forms', records.forms],
    ];
    for (const [group, items] of recordGroups) {
      for (const it of items) {
        entries.push({
          domId: `cp-item-${group}-${it.id}`,
          group,
          href: it.href,
          name: it.label,
          description: it.sublabel,
        });
      }
    }
    return entries;
  }, [navResults, records]);

  // Re-clamp the selected index when the visible item count shrinks (e.g. AI
  // results arrive late and we'd otherwise leave the highlight on a gone row).
  useEffect(() => {
    if (selectedIndex >= flat.length) setSelectedIndex(0);
  }, [flat.length, selectedIndex]);

  const navigate = useCallback((href: string) => {
    router.push(href);
    setOpen(false);
  }, [router]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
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
      if (selected) navigate(selected.href);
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
  const hasAnyResult = flat.length > 0;
  const hasRecords =
    records.beneficiaries.length + records.documents.length + records.forms.length > 0;

  function renderRow(entry: FlatEntry, idx: number) {
    const active = idx === selectedIndex;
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
          onClick={() => navigate(entry.href)}
          tabIndex={-1}
        >
          <span style={styles.itemName}>{entry.name}</span>
          {entry.description && <span style={styles.itemDesc}>{entry.description}</span>}
          <span style={styles.itemHref}>{entry.href}</span>
        </button>
      </li>
    );
  }

  let cursor = 0;
  const navSlice = flat.slice(cursor, cursor + navResults.length);
  cursor += navResults.length;
  const benSlice = flat.slice(cursor, cursor + records.beneficiaries.length);
  cursor += records.beneficiaries.length;
  const docSlice = flat.slice(cursor, cursor + records.documents.length);
  cursor += records.documents.length;
  const formSlice = flat.slice(cursor, cursor + records.forms.length);

  return (
    <div style={styles.backdrop} onClick={() => setOpen(false)}>
      <div
        style={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={t('label')}
        onClick={(e) => e.stopPropagation()}
      >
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
        <div id="cp-list" ref={listRef} style={styles.list}>
          {!hasAnyResult && <p style={styles.empty}>{t('noMatches')}</p>}

          {navResults.length > 0 && (
            <section aria-labelledby="cp-group-navigation">
              <h3 id="cp-group-navigation" style={styles.groupHeader}>
                {t('navigation')}
              </h3>
              <ul style={styles.group} role="listbox" aria-label={t('navigation')}>
                {navSlice.map((entry, i) => renderRow(entry, i))}
              </ul>
            </section>
          )}

          {hasRecords && (
            <section aria-labelledby="cp-group-records">
              <h3 id="cp-group-records" style={styles.groupHeader}>
                {t('records')}
              </h3>

              {records.beneficiaries.length > 0 && (
                <>
                  <h4 style={styles.subGroupHeader}>{t('groupBeneficiaries')}</h4>
                  <ul style={styles.group} role="listbox" aria-label={t('groupBeneficiaries')}>
                    {benSlice.map((entry, i) => renderRow(entry, navResults.length + i))}
                  </ul>
                </>
              )}

              {records.documents.length > 0 && (
                <>
                  <h4 style={styles.subGroupHeader}>{t('groupDocuments')}</h4>
                  <ul style={styles.group} role="listbox" aria-label={t('groupDocuments')}>
                    {docSlice.map((entry, i) =>
                      renderRow(entry, navResults.length + records.beneficiaries.length + i),
                    )}
                  </ul>
                </>
              )}

              {records.forms.length > 0 && (
                <>
                  <h4 style={styles.subGroupHeader}>{t('groupForms')}</h4>
                  <ul style={styles.group} role="listbox" aria-label={t('groupForms')}>
                    {formSlice.map((entry, i) =>
                      renderRow(
                        entry,
                        navResults.length +
                          records.beneficiaries.length +
                          records.documents.length +
                          i,
                      ),
                    )}
                  </ul>
                </>
              )}
            </section>
          )}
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
  input: { width: '100%', padding: '14px 16px', fontSize: 16, border: 'none', borderBottom: '1px solid var(--color-border)', outline: 'none', background: 'var(--color-bg)', color: 'var(--color-fg)', boxSizing: 'border-box' },
  list: { padding: '6px 0', maxHeight: 420, overflowY: 'auto' },
  group: { listStyle: 'none', margin: 0, padding: 0 },
  groupHeader: { fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-muted)', padding: '8px 16px 4px 16px', margin: 0 },
  subGroupHeader: { fontSize: 11, color: 'var(--color-muted)', padding: '4px 22px', margin: 0, fontWeight: 500 },
  item: { padding: '0 6px' },
  itemBtn: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '10px 10px', cursor: 'pointer', textAlign: 'left' },
  itemBtnActive: { background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' },
  itemName: { fontWeight: 600, fontSize: 14, color: 'var(--color-fg)', minWidth: 80 },
  itemDesc: { flex: 1, fontSize: 13, color: 'var(--color-muted)' },
  itemHref: { fontSize: 12, color: 'var(--color-muted)', fontFamily: 'monospace' },
  empty: { padding: '12px 16px', color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  footer: { display: 'flex', gap: 16, padding: '8px 16px', borderTop: '1px solid var(--color-border)', background: 'color-mix(in srgb, var(--color-bg) 80%, transparent)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
};
