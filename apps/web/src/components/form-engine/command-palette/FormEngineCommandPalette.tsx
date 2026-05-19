'use client';

/**
 * FormEngineCommandPalette — Cmd+K global fuzzy-search palette.
 * Indexes forms, catalogs, services from /api/form-engine/*.
 * Supports fuzzy search, 8-hex UID jump, and recents.
 * Ported from casper-zn45/form-engine-ui/lib/fe-command-palette.js.
 */

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import type { FormEngineCatalog, FormEngineService, WorkbenchForm } from '@ga10/shared';
import {
  listCatalogs,
  listServices,
  listWorkbenchForms,
} from '@/lib/api/form-engine';

// ─── Types ────────────────────────────────────────────────────────────────────

type ItemType = 'form' | 'catalog' | 'service' | 'action';

interface IndexItem {
  id: string | number;
  type: ItemType;
  title: string;
  sub: string;
  href: string;
  searchText: string;
  uid?: string;
  icon: string;
}

const RECENT_KEY = 'fe-cmdk-recent';
const MAX_RECENT = 5;

function loadRecent(): IndexItem[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); }
  catch { return []; }
}

function pushRecent(item: IndexItem) {
  const recent = loadRecent().filter((r) => r.href !== item.href);
  recent.unshift(item);
  while (recent.length > MAX_RECENT) recent.pop();
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch { /* noop */ }
}

// ─── Fuzzy scorer ─────────────────────────────────────────────────────────────

function fuzzyScore(query: string, target: string): number | null {
  if (!query) return 0;
  if (!target) return null;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let score = 0; let qi = 0; let lastIdx = -2; let consecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (ti === lastIdx + 1) { consecutive++; score += 5 + consecutive * 2; }
      else { consecutive = 0; score += 1; }
      if (ti === 0 || ' -_'.includes(t.charAt(ti - 1))) score += 3;
      lastIdx = ti; qi++;
    }
  }
  if (qi < q.length) return null;
  score += Math.max(0, 40 - t.length) * 0.2;
  return score;
}

// ─── Item icon map ────────────────────────────────────────────────────────────

const TYPE_ICON: Record<ItemType, string> = {
  form: 'pi pi-file-edit',
  catalog: 'pi pi-tag',
  service: 'pi pi-briefcase',
  action: 'pi pi-bolt',
};

// ─── Result row ───────────────────────────────────────────────────────────────

interface ResultRowProps {
  item: IndexItem & { section?: string };
  isActive: boolean;
  onClick: () => void;
}

function ResultRow({ item, isActive, onClick }: ResultRowProps) {
  return (
    <li
      role="option"
      aria-selected={isActive}
      tabIndex={isActive ? 0 : -1}
      onClick={onClick}
      className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
        isActive ? 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]' : 'hover:bg-[var(--color-hover)]'
      }`}
    >
      <span className={`${item.icon} text-sm shrink-0 ${isActive ? 'text-[var(--color-primary-fg)]' : 'text-[var(--color-muted)]'}`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.title}</p>
        {item.sub && (
          <p className={`text-xs truncate ${isActive ? 'opacity-80' : 'text-[var(--color-muted)]'}`}>{item.sub}</p>
        )}
      </div>
      {item.section && (
        <span className={`text-[10px] shrink-0 ${isActive ? 'opacity-80' : 'text-[var(--color-muted)]'}`}>
          {item.section}
        </span>
      )}
    </li>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface FormEngineCommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function FormEngineCommandPalette({ open, onClose }: FormEngineCommandPaletteProps) {
  const t = useTranslations('formEngine.commandPalette');
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Data queries
  const { data: forms = [] } = useQuery<WorkbenchForm[]>({
    queryKey: ['form-engine', 'workbench-forms'],
    queryFn: () => listWorkbenchForms(),
    enabled: open,
  });
  const { data: catalogs = [] } = useQuery<FormEngineCatalog[]>({
    queryKey: ['form-engine', 'catalogs'],
    queryFn: () => listCatalogs(),
    enabled: open,
  });
  const { data: services = [] } = useQuery<FormEngineService[]>({
    queryKey: ['form-engine', 'services'],
    queryFn: () => listServices(),
    enabled: open,
  });

  // Build index
  const index: IndexItem[] = useMemo(() => {
    const items: IndexItem[] = [];
    for (const f of forms) {
      const title = (() => {
        if (f.titleI18n && typeof f.titleI18n === 'object') {
          const map = f.titleI18n as Record<string, string>;
          return map.en ?? Object.values(map)[0] ?? f.title ?? '';
        }
        return f.title ?? f.fileName ?? String(f.id);
      })();
      items.push({
        id: f.id, type: 'form', title,
        sub: `Form · ${f.status}`,
        href: `/admin/form-engine/editor/${f.uid ?? f.id}`,
        searchText: `${title} ${f.uid ?? ''} ${f.formId ?? ''}`,
        uid: f.uid ?? undefined,
        icon: TYPE_ICON.form,
      });
    }
    for (const c of catalogs) {
      items.push({
        id: c.id, type: 'catalog', title: c.name,
        sub: 'Catalog',
        href: `/admin/form-engine/catalogs`,
        searchText: `${c.name} ${c.uid ?? ''}`,
        uid: c.uid ?? undefined,
        icon: TYPE_ICON.catalog,
      });
    }
    for (const s of services) {
      items.push({
        id: s.id, type: 'service', title: s.name,
        sub: 'Service',
        href: `/admin/form-engine/services`,
        searchText: s.name,
        icon: TYPE_ICON.service,
      });
    }
    return items;
  }, [forms, catalogs, services]);

  // Results
  const results = useMemo(() => {
    const q = query.trim();
    if (!q) {
      return loadRecent().map((r) => ({ ...r, section: t('recent') }));
    }
    // Direct 8-hex UID lookup
    if (/^[0-9a-f]{8}$/i.test(q)) {
      return index
        .filter((i) => (i.uid?.toLowerCase() === q.toLowerCase()) || String(i.id).includes(q))
        .slice(0, 8)
        .map((i) => ({ ...i, section: t('uidMatch') }));
    }
    const scored = index
      .map((item) => ({ item, score: fuzzyScore(q, item.searchText) }))
      .filter((x): x is { item: IndexItem; score: number } => x.score != null)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
    return scored.slice(0, 30);
  }, [query, index, t]);

  // Reset on open
  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Keyboard
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => (i + 1) % Math.max(1, results.length)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => (i - 1 + Math.max(1, results.length)) % Math.max(1, results.length)); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        const item = results[activeIndex];
        if (item) runItem(item);
        return;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, results, activeIndex],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const runItem = useCallback(
    (item: IndexItem) => {
      pushRecent(item);
      router.push(item.href);
      onClose();
    },
    [router, onClose],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/40 backdrop-blur-sm"
      role="dialog"
      aria-modal
      aria-label={t('title')}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-[var(--color-surface)] rounded-xl shadow-2xl w-full max-w-lg overflow-hidden border border-[var(--color-border)]">
        {/* Search input */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--color-border)]">
          <span className="pi pi-search text-[var(--color-muted)] text-sm shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
            placeholder={t('placeholder')}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--color-muted)]"
            role="combobox"
            aria-expanded
            aria-autocomplete="list"
            aria-controls="fe-cmdk-results"
          />
          <kbd className="rounded border border-[var(--color-border)] px-1.5 py-0.5 text-[10px] text-[var(--color-muted)] font-mono">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <ul
          id="fe-cmdk-results"
          role="listbox"
          className="max-h-80 overflow-y-auto py-1"
          aria-label={t('results')}
        >
          {results.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-[var(--color-muted)]">
              {t('noResults')}
            </li>
          ) : (
            results.map((item, i) => (
              <ResultRow
                key={`${item.type}-${item.id}`}
                item={item as IndexItem & { section?: string }}
                isActive={i === activeIndex}
                onClick={() => runItem(item)}
              />
            ))
          )}
        </ul>

        {/* Footer hint */}
        <div className="flex items-center gap-3 px-4 py-2 border-t border-[var(--color-border)] text-[10px] text-[var(--color-muted)]">
          <span><kbd className="font-mono">↑↓</kbd> {t('navigate')}</span>
          <span><kbd className="font-mono">↵</kbd> {t('open')}</span>
          <span><kbd className="font-mono">Esc</kbd> {t('close')}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Hook: open/close with Cmd+K ─────────────────────────────────────────────

export function useFormEngineCommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return { open, setOpen };
}
