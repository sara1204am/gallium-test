'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Btn, Icon, IconBtn } from '../ui';
import { PublishButton } from './PublishButton';
import { ExportMenu } from '../modals/ExportMenu';
import { AIChecksMenu, type AIChecksMenuHandle } from './AIChecksMenu';
import { AIJobsProgress } from './AIJobsProgress';
import { ViewModeToggle, type ViewMode } from './ViewModeToggle';

export interface TranslationsToolbarProps {
  onNewKey: () => void;
  onOpenImport: () => void;
  onOpenPublish: () => void;
  languages: Array<{ code: string; name: string }>;
  onBatchReviewReady: (batchId: string) => void;
  /** Open AIChecksModal at a specific tab (0=Generate, 4=Tone). */
  onOpenAIChecks: (tab?: 0 | 1 | 2 | 3 | 4 | 5) => void;
  /** Already-known missing-translations count by lang (for AI Checks batch generation). */
  missingByLang?: Record<string, number>;
  /** Keys with at least one missing language (for batch generation). */
  keyIdsMissingAny?: string[];
  /** Current density from tweaks store. */
  density: 'compact' | 'comfortable';
  /** Called when user clicks the density IconBtn. */
  onDensityChange: (d: 'compact' | 'comfortable') => void;
  /** Current view mode (table vs tree). */
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  /** Whether the Tweaks panel is open. */
  tweaksOpen: boolean;
  /** Toggle the Tweaks panel. */
  onTweaksToggle: () => void;
}

/**
 * Two-row sticky toolbar matching `tmp/translations_editor_v2/app/root.jsx:68-121`.
 * Row 1 = search + primary actions (AI Checks + Export + Import + Publish + New key).
 * Row 2 = status chips + density toggle + view toggle + Tweaks toggle.
 * No namespace dropdown, no missing-lang dropdown (URL state removed per v2 fidelity).
 */
export function TranslationsToolbar({
  onNewKey,
  onOpenImport,
  onOpenPublish,
  languages,
  onBatchReviewReady,
  onOpenAIChecks,
  missingByLang,
  keyIdsMissingAny = [],
  density,
  onDensityChange,
  viewMode,
  onViewModeChange,
  tweaksOpen,
  onTweaksToggle,
}: TranslationsToolbarProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const t = useTranslations('translationManager.toolbar');
  const tAria = useTranslations('translationManager.shell.aria');
  const [exportOpen, setExportOpen] = useState(false);
  const aiChecksRef = useRef<AIChecksMenuHandle>(null);

  const [search, setSearch] = useState(sp.get('search') ?? '');
  const [status, setStatus] = useState(sp.get('status') ?? 'all');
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

  // Debounce search → URL
  useEffect(() => {
    const tid = setTimeout(() => {
      const params = new URLSearchParams(sp.toString());
      if (search) params.set('search', search);
      else params.delete('search');
      router.replace(`?${params.toString()}`, { scroll: false });
    }, 300);
    return () => clearTimeout(tid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sp.toString, router.replace]);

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
      {/* Row 1 — search + primary actions (prototype root.jsx:78-98) */}
      <div
        style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
      >
        {/* Search field */}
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
        <PublishButton onOpen={onOpenPublish} />
        <Btn variant="primary" icon="plus" onClick={onNewKey}>
          {t('newKey')}
        </Btn>
      </div>

      {/* Row 2 — status chips + density + view toggle + Tweaks toggle */}
      <div
        style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
      >
        {/* Status filter chips */}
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
        <div style={{ flex: 1 }} />

        {/* Density toggle */}
        <IconBtn
          name={density === 'compact' ? 'grid' : 'list'}
          size={17}
          color="var(--tm-text-2)"
          onClick={() => onDensityChange(density === 'compact' ? 'comfortable' : 'compact')}
          title={density === 'compact' ? 'Switch to comfortable rows' : 'Switch to compact rows'}
        />

        <ViewModeToggle value={viewMode} onChange={onViewModeChange} />

        {/* Tweaks toggle */}
        <IconBtn
          name="settings"
          size={17}
          color={tweaksOpen ? 'var(--tm-accent)' : 'var(--tm-text-2)'}
          onClick={onTweaksToggle}
          title="Tweaks"
        />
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
        onOpenAIChecks={onOpenAIChecks}
      />
    </div>
  );
}
