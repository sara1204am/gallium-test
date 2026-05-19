'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NAVIGATION_TOOLS } from '@/server/ai/tools/navigation.tools';

function useDebouncedValue<T>(value: T, delay: number = 300): T {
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

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const debouncedQuery = useDebouncedValue(query, 150);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  // Reset selection to top when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedQuery]);

  const results = debouncedQuery.trim()
    ? NAVIGATION_TOOLS
        .map((t) => ({ ...t, score: scoreMatch(t.name, t.keywords, debouncedQuery) }))
        .filter((t) => t.score > 0)
        .sort((a, b) => b.score - a.score)
    : NAVIGATION_TOOLS.map((t) => ({ ...t, score: 1 }));

  const navigate = useCallback((href: string) => {
    router.push(href);
    setOpen(false);
  }, [router]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = results[selectedIndex];
      if (selected) navigate(selected.href);
    }
  }

  // Scroll active item into view
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const activeItem = list.querySelector('[aria-selected="true"]') as HTMLElement | null;
    activeItem?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  if (!open) return null;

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
          aria-activedescendant={results[selectedIndex] ? `cp-item-${results[selectedIndex].id}` : undefined}
          role="combobox"
          aria-expanded={open}
          aria-controls="cp-list"
        />
        <ul id="cp-list" ref={listRef} style={styles.list} role="listbox">
          {results.length === 0 && (
            <li style={styles.empty}>{t('noMatches')}</li>
          )}
          {results.map((t, i) => {
            const active = i === selectedIndex;
            return (
              <li
                key={t.id}
                id={`cp-item-${t.id}`}
                style={styles.item}
                role="option"
                aria-selected={active}
                tabIndex={-1}
              >
                <button
                  type="button"
                  style={{ ...styles.itemBtn, ...(active ? styles.itemBtnActive : {}) }}
                  onClick={() => navigate(t.href)}
                  tabIndex={-1}
                >
                  <span style={styles.itemName}>{t.name}</span>
                  <span style={styles.itemDesc}>{t.description}</span>
                  <span style={styles.itemHref}>{t.href}</span>
                </button>
              </li>
            );
          })}
        </ul>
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
  list: { listStyle: 'none', margin: 0, padding: '6px 0', maxHeight: 360, overflowY: 'auto' },
  item: { padding: '0 6px' },
  itemBtn: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '10px 10px', cursor: 'pointer', textAlign: 'left' },
  itemBtnActive: { background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' },
  itemName: { fontWeight: 600, fontSize: 14, color: 'var(--color-fg)', minWidth: 80 },
  itemDesc: { flex: 1, fontSize: 13, color: 'var(--color-muted)' },
  itemHref: { fontSize: 12, color: 'var(--color-muted)', fontFamily: 'monospace' },
  empty: { padding: '12px 16px', color: 'var(--color-muted)', fontSize: 14 },
  footer: { display: 'flex', gap: 16, padding: '8px 16px', borderTop: '1px solid var(--color-border)', background: 'color-mix(in srgb, var(--color-bg) 80%, transparent)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
};
