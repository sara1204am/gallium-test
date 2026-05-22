'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { listOffices } from '@/lib/api/office';

const LIBRARY_TYPES = ['document', 'link', 'video', 'image', 'audio', 'embed'] as const;
const LIBRARY_STATUSES = ['draft', 'published', 'archived'] as const;
const SCAN_STATUSES = ['PENDING', 'CLEAN', 'INFECTED'] as const;

function getMulti(sp: URLSearchParams, key: string): string[] {
  return sp.get(key)?.split(',').filter(Boolean) ?? [];
}

// ─── Collapsible dropdown filter section ─────────────────────────────────────

function FilterSection({
  label,
  piIcon,
  summary,
  children,
}: {
  label: string;
  piIcon: string;
  summary: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 px-0.5">
        {label}
      </span>
      <div ref={wrapRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:border-indigo-300 dark:hover:border-indigo-600 transition-colors"
        >
          <i className={`pi pi-${piIcon} text-gray-400 dark:text-gray-500 text-[13px]`} />
          <span className="flex-1 text-left text-gray-700 dark:text-gray-200 truncate text-[13px]">
            {summary}
          </span>
          <i
            className={`pi pi-chevron-down text-gray-400 text-[10px] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {open && (
          <div className="absolute top-full left-0 right-0 mt-1 z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1.5 flex flex-col">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterOption({
  type,
  checked,
  onChange,
  children,
}: {
  type: 'checkbox' | 'radio';
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700/40 cursor-pointer text-[13px] text-gray-700 dark:text-gray-200">
      <input
        type={type}
        checked={checked}
        onChange={onChange}
        className="accent-indigo-600 w-3.5 h-3.5 shrink-0"
      />
      {children}
    </label>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function LibraryFilterBar() {
  const t = useTranslations('dashboardPages.library');
  const router = useRouter();
  const searchParams = useSearchParams();

  const [categoryInput, setCategoryInput] = useState(searchParams.get('categoryCt') ?? '');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  const { data: officesData } = useQuery({
    queryKey: ['offices', 'list'],
    queryFn: () => listOffices({ limit: 200 }),
    staleTime: 300_000,
  });

  useEffect(() => {
    setCategoryInput(searchParams.get('categoryCt') ?? '');
  }, [searchParams]);

  const updateParam = useCallback(
    (key: string, value: string | string[] | null) => {
      const p = new URLSearchParams(searchParams.toString());
      if (!value || (Array.isArray(value) && value.length === 0)) {
        p.delete(key);
      } else if (Array.isArray(value)) {
        p.set(key, value.join(','));
      } else {
        p.set(key, value);
      }
      router.replace(`?${p.toString()}`, { scroll: false });
    },
    [searchParams, router],
  );

  function toggleMulti(key: string, value: string) {
    const current = getMulti(searchParams, key);
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    updateParam(key, next);
  }

  function handleCategoryChange(value: string) {
    setCategoryInput(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateParam('categoryCt', value || null);
    }, 300);
  }

  function addTag(raw: string) {
    const tag = raw.trim();
    if (!tag) return;
    const current = getMulti(searchParams, 'tags');
    if (!current.includes(tag)) updateParam('tags', [...current, tag]);
    setTagDraft('');
  }

  function removeTag(tag: string) {
    updateParam('tags', getMulti(searchParams, 'tags').filter((v) => v !== tag));
  }

  function clearAll() {
    router.replace('?', { scroll: false });
    setCategoryInput('');
    setTagDraft('');
  }

  const selectedTypes = getMulti(searchParams, 'types');
  const selectedStatuses = getMulti(searchParams, 'statuses');
  const selectedScanStatuses = getMulti(searchParams, 'scanStatus');
  const selectedTags = getMulti(searchParams, 'tags');
  const selectedOffice = searchParams.get('officeId') ?? '';

  const hasFilters =
    selectedTypes.length > 0 ||
    selectedStatuses.length > 0 ||
    selectedScanStatuses.length > 0 ||
    selectedTags.length > 0 ||
    !!categoryInput ||
    !!selectedOffice;

  const typeSummary =
    selectedTypes.length === 0 ? 'All types' :
    selectedTypes.length === 1 ? selectedTypes[0]! :
    `${selectedTypes.length} selected`;

  const statusSummary =
    selectedStatuses.length === 0 ? 'All statuses' :
    selectedStatuses.length === 1 ? selectedStatuses[0]! :
    `${selectedStatuses.length} selected`;

  const scanSummary =
    selectedScanStatuses.length === 0 ? 'All' :
    selectedScanStatuses.length === 1 ? selectedScanStatuses[0]! :
    `${selectedScanStatuses.length} selected`;

  const officeSummary = selectedOffice
    ? (officesData?.rows.find((o) => o.id === selectedOffice)?.name ?? selectedOffice)
    : t('filters.allOffices');

  return (
    <aside className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 flex flex-col gap-3.5 shadow-sm w-full">

      {/* Type */}
      <FilterSection label={t('filters.type')} piIcon="file" summary={typeSummary}>
        {LIBRARY_TYPES.map((type) => (
          <FilterOption
            key={type}
            type="checkbox"
            checked={selectedTypes.includes(type)}
            onChange={() => toggleMulti('types', type)}
          >
            <span className="capitalize">{type}</span>
          </FilterOption>
        ))}
      </FilterSection>

      {/* Status */}
      <FilterSection label={t('filters.status')} piIcon="circle" summary={statusSummary}>
        {LIBRARY_STATUSES.map((status) => (
          <FilterOption
            key={status}
            type="checkbox"
            checked={selectedStatuses.includes(status)}
            onChange={() => toggleMulti('statuses', status)}
          >
            <span className="capitalize">{status}</span>
          </FilterOption>
        ))}
      </FilterSection>

      {/* Scan status */}
      <FilterSection label={t('filters.scanStatus')} piIcon="shield" summary={scanSummary}>
        {SCAN_STATUSES.map((ss) => (
          <FilterOption
            key={ss}
            type="checkbox"
            checked={selectedScanStatuses.includes(ss)}
            onChange={() => toggleMulti('scanStatus', ss)}
          >
            {ss}
          </FilterOption>
        ))}
      </FilterSection>

      {/* Category */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 px-0.5">
          {t('filters.category')}
        </span>
        <div className="flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-indigo-300 dark:hover:border-indigo-600 transition-colors">
          <i className="pi pi-folder text-gray-400 dark:text-gray-500 text-[13px]" />
          <input
            type="text"
            value={categoryInput}
            onChange={(e) => handleCategoryChange(e.target.value)}
            placeholder={t('filters.categoryPlaceholder')}
            className="flex-1 bg-transparent text-[13px] text-gray-700 dark:text-gray-200 outline-none placeholder:text-gray-400"
          />
        </div>
      </div>

      {/* Tags */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 px-0.5">
          {t('filters.tags')}
        </span>
        <div className="flex flex-wrap items-center gap-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-indigo-300 dark:hover:border-indigo-600 transition-colors min-h-[38px]">
          <i className="pi pi-tag text-gray-400 dark:text-gray-500 text-[13px]" />
          {selectedTags.map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-xs font-medium border border-indigo-100 dark:border-indigo-800"
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="leading-none text-indigo-400 hover:text-indigo-700 ml-0.5 text-sm"
              >
                ×
              </button>
            </span>
          ))}
          <input
            type="text"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tagDraft); }
            }}
            onBlur={() => addTag(tagDraft)}
            placeholder={selectedTags.length === 0 ? t('filters.tagsPlaceholder') : ''}
            className="flex-1 min-w-[60px] bg-transparent text-[13px] text-gray-700 dark:text-gray-200 outline-none placeholder:text-gray-400"
          />
        </div>
      </div>

      {/* Office */}
      <FilterSection label={t('filters.office')} piIcon="building" summary={officeSummary}>
        <FilterOption
          type="radio"
          checked={selectedOffice === ''}
          onChange={() => updateParam('officeId', null)}
        >
          {t('filters.allOffices')}
        </FilterOption>
        {officesData?.rows.map((o) => (
          <FilterOption
            key={o.id}
            type="radio"
            checked={selectedOffice === o.id}
            onChange={() => updateParam('officeId', o.id)}
          >
            {o.name ?? o.code}
          </FilterOption>
        ))}
      </FilterSection>

      {/* Clear all */}
      {hasFilters && (
        <button
          type="button"
          onClick={clearAll}
          className="text-[13px] text-indigo-600 dark:text-indigo-400 hover:underline text-left pt-2 mt-0.5 border-t border-gray-100 dark:border-gray-800"
        >
          {t('filters.clearAll')}
        </button>
      )}
    </aside>
  );
}
