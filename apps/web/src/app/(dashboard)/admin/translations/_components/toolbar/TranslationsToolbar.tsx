'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import type { OverlayPanel } from 'primereact/overlaypanel';
import { Btn, Icon } from '../ui';
import { NotificationsBell } from './NotificationsBell';
import { PublishButton } from './PublishButton';
import { ExportMenu } from '../modals/ExportMenu';
import { AIChecksMenu, type AIChecksMenuHandle } from './AIChecksMenu';
import { AIJobsProgress } from './AIJobsProgress';
import { ViewModeToggle, type ViewMode } from './ViewModeToggle';
import { useSpotlight } from '../onboarding/SpotlightContext';
import { listKeys } from '@/lib/api/translations';

export interface TranslationsToolbarProps {
  onNewKey: () => void;
  onOpenImport: () => void;
  onOpenDocs: () => void;
  onOpenPublish: () => void;
  languages: Array<{ code: string; name: string }>;
  /** Called when a `generate-translations` batch finishes — opens the bulk-review dialog. */
  onBatchReviewReady: (batchId: string) => void;
  /** Called when a `detect-shared` batch finishes — opens the candidates wizard. */
  onSharedReviewReady: (batchId: string) => void;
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
  onSharedReviewReady,
  onToneReady,
  viewMode,
  onViewModeChange,
}: TranslationsToolbarProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const t = useTranslations('translationManager.toolbar');
  const tAria = useTranslations('translationManager.shell.aria');
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const exportPanelRef = useRef<OverlayPanel>(null);
  const aiChecksRef = useRef<AIChecksMenuHandle>(null);
  const publishWrapperRef = useRef<HTMLDivElement | null>(null);
  const missingLangWrapperRef = useRef<HTMLDivElement | null>(null);
  const { requestSpotlight } = useSpotlight();

  const STATUS_OPTIONS = useMemo(
    () => [
      { label: t('statusAll'), value: 'all' },
      { label: t('statusComplete'), value: 'Complete' },
      { label: t('statusIncomplete'), value: 'Incomplete' },
      { label: t('statusDraft'), value: 'Draft' },
      { label: t('statusOrphaned'), value: 'Orphaned' },
    ],
    [t],
  );
  useEffect(() => {
    requestSpotlight(1, publishWrapperRef);
  }, [requestSpotlight]);
  useEffect(() => {
    requestSpotlight(3, missingLangWrapperRef);
  }, [requestSpotlight]);

  const [search, setSearch] = useState(sp.get('search') ?? '');
  const [namespace, setNamespace] = useState(sp.get('namespace') ?? 'all');
  const [status, setStatus] = useState(sp.get('status') ?? 'all');
  const [missingLang, setMissingLang] = useState(sp.get('missingLang') ?? 'all');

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
        const langsRes = await fetch('/api/translations/languages', { credentials: 'include' }).then((r) => r.json());
        const langs: NamespaceOption[] = [
          { label: t('missingLangAll'), value: 'all' },
          ...(langsRes.languages ?? []).map(
            (l: { language: { code: string; name: string } }) => ({ label: l.language.name, value: l.language.code }),
          ),
        ];
        setLangOptions(langs);
      } catch {
        // ignore
      }
      try {
        // Derive namespaces from a sample fetch — first segment of each keyPath.
        const keysRes = await fetch('/api/translations/keys?pageSize=200', { credentials: 'include' }).then((r) =>
          r.json(),
        );
        const set = new Set<string>();
        for (const k of keysRes.keys ?? []) {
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
        background: '#fff',
        borderBottom: '1px solid var(--tm-border)',
        padding: '10px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        position: 'sticky',
        top: 0,
        zIndex: 40,
      }}
    >
      {/* Row 1 — filters */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="p-input-icon-left" style={{ flex: 1, minWidth: 220, maxWidth: 360 }}>
          <i className="pi pi-search" aria-hidden="true" />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
            style={{ width: '100%' }}
          />
        </span>
        <Dropdown
          value={namespace}
          options={namespaces}
          onChange={(e) => {
            setNamespace(e.value);
            pushFilter('namespace', e.value);
          }}
          placeholder={t('namespacePlaceholder')}
          style={{ minWidth: 160 }}
        />
        <Dropdown
          value={status}
          options={STATUS_OPTIONS}
          onChange={(e) => {
            setStatus(e.value);
            pushFilter('status', e.value);
          }}
          placeholder={t('statusPlaceholder')}
          style={{ minWidth: 160 }}
        />
        <div ref={missingLangWrapperRef}>
          <Dropdown
            value={missingLang}
            options={langOptions}
            onChange={(e) => {
              setMissingLang(e.value);
              pushFilter('missingLang', e.value === 'all' ? '' : e.value);
            }}
            placeholder={t('missingLangPlaceholder')}
            style={{ minWidth: 160 }}
          />
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <ViewModeToggle value={viewMode} onChange={onViewModeChange} />
        </div>
      </div>

      {/* Row 2 — actions */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn variant="primary" icon="plus" onClick={onNewKey}>
          {t('newKey')}
        </Btn>
        <Btn variant="outline" icon="upload" onClick={onOpenImport}>
          {t('import')}
        </Btn>
        <button
          type="button"
          ref={exportButtonRef}
          onClick={(e) => exportPanelRef.current?.toggle(e)}
          aria-haspopup="menu"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 12px',
            border: '1px solid var(--tm-border)',
            borderRadius: 6,
            background: '#fff',
            color: 'var(--tm-text)',
            cursor: 'pointer',
            fontFamily: 'var(--tm-font)',
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <Icon name="download" size={13} color="currentColor" />
          {t('export')}
          <Icon name="chevronDown" size={11} color="currentColor" />
        </button>
        <Btn
          variant="outline"
          icon="sparkles"
          onClick={(e) => aiChecksRef.current?.toggle(e)}
          title={t('aiChecks')}
          aria-label={tAria('aiChecks')}
        >
          {t('aiChecks')}
        </Btn>
        <AIJobsProgress />
        <div style={{ width: 1, height: 20, background: 'var(--tm-border)' }} aria-hidden="true" />
        <div ref={publishWrapperRef}>
          <PublishButton onOpen={onOpenPublish} />
        </div>
        <NotificationsBell onReviewBatch={onBatchReviewReady} />
        <Btn variant="ghost" icon="book" onClick={onOpenDocs} title={tAria('documentation')} aria-label={tAria('documentation')}>
          {t('docs')}
        </Btn>
      </div>
      <ExportMenu ref={exportPanelRef} languages={languages} />
      <AIChecksMenu
        ref={aiChecksRef}
        languages={languages}
        missingByLang={missingByLang}
        keyIdsMissingAny={keyIdsMissingAny}
        onBatchDone={(batchId) => {
          if (batchId) onBatchReviewReady(batchId);
        }}
        onSharedDone={(batchId) => {
          if (batchId) onSharedReviewReady(batchId);
        }}
        onToneDone={(lang) => onToneReady(lang)}
      />
    </div>
  );
}
