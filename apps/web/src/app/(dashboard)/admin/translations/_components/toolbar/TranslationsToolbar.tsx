'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Btn, Icon } from '../ui';
import { PublishButton } from './PublishButton';
import { ExportMenu } from '../modals/ExportMenu';
import { AIChecksMenu, type AIChecksMenuHandle } from './AIChecksMenu';
import { AIJobsProgress } from './AIJobsProgress';
import { ViewModeToggle, type ViewMode } from './ViewModeToggle';
import { listKeys, listLanguages } from '@/lib/api/translations';

export interface TranslationsToolbarProps {
  onNewKey: () => void;
  onOpenImport: () => void;
  onOpenDocs: () => void;
  onOpenPublish: () => void;
  languages: Array<{ code: string; name: string }>;
  /** Called when a `generate-translations` batch finishes — opens the bulk-review dialog. */
  onBatchReviewReady: (batchId: string) => void;
  /** Called when a `check-tone` job finishes — opens ToneConsistencyDialog. */
  onToneReady: (lang: string) => void;
  /** Current view mode (table vs tree). */
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

interface NamespaceOption {
  label: string;
  value: string;
}

/**
 * Two-row sticky toolbar matching `tm-screen1.jsx` TopBar. Row 1 = filters
 * (search + namespace + status + missing-lang). Row 2 = action buttons.
 * Filters are URL-synced so reloads and back/forward preserve state.
 */
export function TranslationsToolbar({
  onNewKey,
  onOpenImport,
  onOpenDocs,
  onOpenPublish,
  languages,
  onBatchReviewReady,
  onToneReady,
  viewMode,
  onViewModeChange,
}: TranslationsToolbarProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const t = useTranslations('translationManager.toolbar');
  const tAria = useTranslations('translationManager.shell.aria');
  const [exportOpen, setExportOpen] = useState(false);
  const aiChecksRef = useRef<AIChecksMenuHandle>(null);
  const publishWrapperRef = useRef<HTMLDivElement | null>(null);
  const missingLangWrapperRef = useRef<HTMLDivElement | null>(null);

  const [search, setSearch] = useState(sp.get('search') ?? '');
  const [namespace, setNamespace] = useState(sp.get('namespace') ?? 'all');
  const [status, setStatus] = useState(sp.get('status') ?? 'all');
  const [missingLang, setMissingLang] = useState(sp.get('missingLang') ?? 'all');
  const [needsReview, setNeedsReview] = useState(sp.get('needsReview') === '1');
  const activeStatusChip = needsReview
    ? 'needsReview'
    : status === 'Draft'
      ? 'draft'
      : status === 'Incomplete'
        ? 'incomplete'
        : 'all';
  const setStatusChip = (v: string) => {
    const params = new URLSearchParams(sp.toString());
    params.delete('status');
    params.delete('needsReview');
    if (v === 'draft') {
      params.set('status', 'Draft');
      setStatus('Draft');
      setNeedsReview(false);
    } else if (v === 'incomplete') {
      params.set('status', 'Incomplete');
      setStatus('Incomplete');
      setNeedsReview(false);
    } else if (v === 'needsReview') {
      params.set('needsReview', '1');
      setStatus('all');
      setNeedsReview(true);
    } else {
      setStatus('all');
      setNeedsReview(false);
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  };
  const STATUS_CHIPS = [
    { v: 'all', label: t('statusAll') },
    { v: 'draft', label: t('statusDraft') },
    { v: 'incomplete', label: t('statusIncomplete') },
    { v: 'needsReview', label: t('filterNeedsReview') },
  ];

  const [namespaces, setNamespaces] = useState<NamespaceOption[]>([
    { label: t('namespaceAll'), value: 'all' },
  ]);
  const [langOptions, setLangOptions] = useState<NamespaceOption[]>([
    { label: t('missingLangAll'), value: 'all' },
  ]);
  const [missingByLang, setMissingByLang] = useState<Record<string, number>>({});
  const [keyIdsMissingAny, setKeyIdsMissingAny] = useState<string[]>([]);

  // Compute the "missing translations" inventory used by the AI Checks menu
  // (badge counts + the keyIds passed to batch generation).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await listKeys({ pageSize: 200 });
        if (cancelled) return;
        const byLang: Record<string, number> = {};
        const missingIds = new Set<string>();
        for (const k of res.keys) {
          for (const l of languages) {
            const v = k.values[l.code];
            if (!v?.value) {
              byLang[l.code] = (byLang[l.code] ?? 0) + 1;
              missingIds.add(k.id);
            }
          }
        }
        setMissingByLang(byLang);
        setKeyIdsMissingAny(Array.from(missingIds));
      } catch {
        // ignore — menu still works, just without preview counts.
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-fetch whenever the active language set changes (rare but possible).
  }, [languages]);

  // Debounce search → URL
  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams(sp.toString());
      if (search) params.set('search', search);
      else params.delete('search');
      router.replace(`?${params.toString()}`, { scroll: false });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sp.toString, router.replace]);

  const pushFilter = (k: string, v: string) => {
    const params = new URLSearchParams(sp.toString());
    if (v && v !== 'all') params.set(k, v);
    else params.delete(k);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  useEffect(() => {
    void (async () => {
      try {
        // Typed client (auto-retries the post-login `token_missing` race, P0-3).
        const langsRes = await listLanguages();
        const langs: NamespaceOption[] = [
          { label: t('missingLangAll'), value: 'all' },
          ...langsRes.languages.map((l) => ({ label: l.language.name, value: l.language.code })),
        ];
        setLangOptions(langs);
      } catch {
        // ignore
      }
      try {
        // Derive namespaces from a sample fetch — first segment of each keyPath.
        const keysRes = await listKeys({ pageSize: 200 });
        const set = new Set<string>();
        for (const k of keysRes.keys) {
          if (k.namespace) set.add(k.namespace);
        }
        setNamespaces([
          { label: t('namespaceAll'), value: 'all' },
          ...Array.from(set)
            .sort()
            .map((ns) => ({ label: ns, value: ns })),
        ]);
      } catch {
        // ignore
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      style={{
        background: 'var(--tm-surface)',
        borderBottom: '1px solid var(--tm-border)',
        padding: '12px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        position: 'sticky',
        top: 0,
        zIndex: 40,
      }}
    >
      {/* Row 1 — search + primary actions (prototype TranslationsToolbar row 1) */}
      <div
        className="tm-toolbar-row1-filters"
        style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
      >
        {/* Search field — restyled to the prototype's rounded input with an
            inset leading search glyph. Keeps the PrimeReact InputText so the
            value/aria wiring is unchanged. */}
        <div style={{ position: 'relative', flex: 1, minWidth: 240, maxWidth: 380 }}>
          <Icon
            name="search"
            size={16}
            color="var(--tm-text-3)"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              pointerEvents: 'none',
            }}
          />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: 9,
              fontSize: 13.5,
              border: '1px solid var(--tm-border)',
              background: 'var(--tm-surface)',
              color: 'var(--tm-text)',
            }}
          />
        </div>
        <div style={{ flex: 1 }} />
        <Btn
          variant="ghost"
          icon="sparkles"
          onClick={(e) => aiChecksRef.current?.toggle(e)}
          title={t('aiChecks')}
          aria-label={tAria('aiChecks')}
          style={{ color: 'var(--tm-ai)' }}
        >
          {t('aiChecks')}
        </Btn>
        <Btn
          variant="outline"
          icon="download"
          onClick={() => setExportOpen(true)}
          aria-haspopup="dialog"
        >
          {t('export')}
        </Btn>
        <Btn variant="outline" icon="upload" onClick={onOpenImport}>
          {t('import')}
        </Btn>
        <AIJobsProgress />
        <div style={{ width: 1, height: 22, background: 'var(--tm-border)' }} aria-hidden="true" />
        <div ref={publishWrapperRef}>
          <PublishButton onOpen={onOpenPublish} />
        </div>
        <Btn variant="primary" icon="plus" onClick={onNewKey}>
          {t('newKey')}
        </Btn>
      </div>

      {/* Row 2 — filters + view toggle (prototype TranslationsToolbar row 2) */}
      <div
        className="tm-action-row"
        style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Dropdown
          value={namespace}
          options={namespaces}
          onChange={(e) => {
            setNamespace(e.value);
            pushFilter('namespace', e.value);
          }}
          placeholder={t('namespacePlaceholder')}
          aria-label={t('namespacePlaceholder')}
          style={{ minWidth: 160 }}
        />
        <div
          role="group"
          aria-label={t('statusPlaceholder')}
          style={{ display: 'flex', gap: 6, alignItems: 'center' }}
        >
          {STATUS_CHIPS.map((c) => {
            const on = activeStatusChip === c.v;
            return (
              <button
                key={c.v}
                type="button"
                onClick={() => setStatusChip(c.v)}
                aria-pressed={on}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '4px 11px',
                  borderRadius: 7,
                  fontSize: 12.5,
                  fontWeight: 500,
                  fontFamily: 'var(--tm-font)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  border: `1px solid ${on ? 'transparent' : 'var(--tm-border)'}`,
                  background: on ? 'var(--tm-accent-light)' : 'var(--tm-surface-2)',
                  color: on ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                }}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        <div ref={missingLangWrapperRef}>
          <Dropdown
            value={missingLang}
            options={langOptions}
            onChange={(e) => {
              setMissingLang(e.value);
              pushFilter('missingLang', e.value === 'all' ? '' : e.value);
            }}
            placeholder={t('missingLangPlaceholder')}
            aria-label={t('missingLangPlaceholder')}
            style={{ minWidth: 160 }}
          />
        </div>
        <div style={{ flex: 1 }} />
        <Btn
          variant="ghost"
          icon="book"
          onClick={onOpenDocs}
          title={tAria('documentation')}
          aria-label={tAria('documentation')}
        >
          {t('docs')}
        </Btn>
        <ViewModeToggle value={viewMode} onChange={onViewModeChange} />
      </div>
      <ExportMenu open={exportOpen} onClose={() => setExportOpen(false)} languages={languages} />
      <AIChecksMenu
        ref={aiChecksRef}
        languages={languages}
        missingByLang={missingByLang}
        keyIdsMissingAny={keyIdsMissingAny}
        onBatchDone={(batchId) => {
          if (batchId) onBatchReviewReady(batchId);
        }}
        onToneDone={(lang) => onToneReady(lang)}
      />
    </div>
  );
}
