'use client';

/**
 * AI Checks dropdown menu — replaces the disabled "AI Checks ▾" placeholder.
 * Each entry enqueues a worker job (or runs sync for lengths/glossary), then
 * registers it in the AI Jobs Zustand store so the toolbar shows a progress
 * bar. Last-run timestamps come from `translation_ai_report`.
 *
 * Phase 4 — glossary + tone entries are now enabled. Glossary runs
 * synchronously then redirects to /admin/translations/ai-reports. Tone is a
 * per-lang sub-menu enqueueing one job each (`check-tone:<lang>`); the
 * `onToneDone` callback is fired by `useAIJobsTracker` when the worker
 * finishes — `TranslationsClient` uses that to open `ToneConsistencyDialog`.
 */
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { OverlayPanel } from 'primereact/overlaypanel';
import {
  AIConfigurationError,
  aiCheckGlossary,
  aiCheckLengths,
  aiCheckPlaceholders,
  aiCheckTone,
  aiDetectShared,
  aiGenerateBatch,
  aiRunAllChecks,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { useAIJobsStore } from '../../_hooks/useAIJobsStore';
import { Icon, type IconName } from '../ui';

export interface AIChecksMenuHandle {
  toggle: (event: React.SyntheticEvent) => void;
}

export interface AIChecksMenuProps {
  languages: Array<{ code: string; name: string }>;
  onBatchDone: (batchId: string | null) => void;
  /** Fired when a `detect-shared` job finishes — opens the candidates wizard. */
  onSharedDone?: (batchId: string | null) => void;
  /** Fired when a `check-tone` job finishes — opens ToneConsistencyDialog. */
  onToneDone?: (lang: string) => void;
  /** Already-known missing-translations count by lang. */
  missingByLang?: Record<string, number>;
  /** Keys with at least one missing language (for batch generation). */
  keyIdsMissingAny?: string[];
}

interface ActionState {
  running: boolean;
  doneAt: string | null;
}

export const AIChecksMenu = forwardRef<AIChecksMenuHandle, AIChecksMenuProps>(function AIChecksMenu(
  { languages, onBatchDone, onSharedDone, onToneDone, missingByLang, keyIdsMissingAny = [] },
  ref,
) {
  const overlayRef = useRef<OverlayPanel>(null);
  const toastRef = useTranslationsToast();
  const startJob = useAIJobsStore((s) => s.start);
  const router = useRouter();
  const t = useTranslations('translationManager.toolbar.aiChecksMenu');
  const [states, setStates] = useState<Record<string, ActionState>>({});
  const [toneOpen, setToneOpen] = useState(false);

  useImperativeHandle(ref, () => ({
    toggle: (e) => overlayRef.current?.toggle(e),
  }));

  const setState = (id: string, patch: Partial<ActionState>) =>
    setStates((s) => ({
      ...s,
      [id]: { ...(s[id] ?? { running: false, doneAt: null }), ...patch },
    }));

  const showAiError = (e: unknown) => {
    if (e instanceof AIConfigurationError) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'AI not configured',
        detail: 'Set AI_KEY to use AI features.',
        life: 4000,
      });
      return;
    }
    toastRef.current?.show({
      severity: 'error',
      summary: 'AI request failed',
      detail: e instanceof Error ? e.message : 'Unknown',
      life: 4000,
    });
  };

  const runGenerateLang = async (lang: string) => {
    const id = `gen-${lang}`;
    setState(id, { running: true });
    try {
      if (keyIdsMissingAny.length === 0) {
        toastRef.current?.show({
          severity: 'info',
          summary: 'Nothing to generate',
          detail: 'No missing translations detected.',
          life: 2500,
        });
        setState(id, { running: false });
        return;
      }
      const res = await aiGenerateBatch({ keyIds: keyIdsMissingAny, targetLangs: [lang] });
      startJob({
        jobId: res.jobId,
        kind: 'generate-translations',
        label: `Generating ${lang} translations`,
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: (batchId) => onBatchDone(batchId),
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runGenerateAll = async () => {
    const id = 'gen-all';
    setState(id, { running: true });
    try {
      if (keyIdsMissingAny.length === 0 || languages.length === 0) {
        toastRef.current?.show({
          severity: 'info',
          summary: 'Nothing to generate',
          detail: 'No missing translations detected.',
          life: 2500,
        });
        setState(id, { running: false });
        return;
      }
      const targetLangs = languages.map((l) => l.code);
      const res = await aiGenerateBatch({ keyIds: keyIdsMissingAny, targetLangs });
      startJob({
        jobId: res.jobId,
        kind: 'generate-translations',
        label: `Generating ${res.count} translations`,
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: (batchId) => onBatchDone(batchId),
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runDetectShared = async () => {
    const id = 'detect-shared';
    setState(id, { running: true });
    try {
      const res = await aiDetectShared();
      startJob({
        jobId: res.jobId,
        kind: 'detect-shared',
        label: 'Detecting shared candidates',
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: (batchId) => onSharedDone?.(batchId ?? res.batchId),
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runPlaceholders = async () => {
    const id = 'check-placeholders';
    setState(id, { running: true });
    try {
      const res = await aiCheckPlaceholders();
      startJob({
        jobId: res.jobId,
        kind: 'check-placeholders',
        label: 'Checking placeholder integrity',
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runLengths = async () => {
    const id = 'check-lengths';
    setState(id, { running: true });
    try {
      const res = await aiCheckLengths();
      toastRef.current?.show({
        severity: 'success',
        summary: 'Lengths checked',
        detail: `${res.issues.length} issue${res.issues.length === 1 ? '' : 's'} across ${res.totalAnalyzed} values.`,
        life: 3500,
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runGlossary = async () => {
    const id = 'check-glossary';
    setState(id, { running: true });
    try {
      const res = await aiCheckGlossary();
      toastRef.current?.show({
        severity: 'success',
        summary: 'Glossary checked',
        detail: `${res.deviations.length} deviation${res.deviations.length === 1 ? '' : 's'} across ${res.totalEntries} entries.`,
        life: 3500,
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
      router.push('/admin/translations/ai-reports');
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runToneForLang = async (lang: string) => {
    const id = `check-tone-${lang}`;
    setState(id, { running: true });
    setToneOpen(false);
    try {
      const res = await aiCheckTone(lang);
      startJob({
        jobId: res.jobId,
        kind: 'check-tone',
        label: `Checking ${lang} tone`,
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: () => onToneDone?.(lang),
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  const runAll = async () => {
    const id = 'run-all';
    setState(id, { running: true });
    try {
      const res = await aiRunAllChecks();
      startJob({
        jobId: res.jobId,
        kind: 'run-all-checks',
        label: 'Running all AI checks',
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
      });
      setState(id, { running: false, doneAt: new Date().toISOString() });
    } catch (e) {
      showAiError(e);
      setState(id, { running: false });
    }
  };

  return (
    <OverlayPanel
      ref={overlayRef}
      style={{ width: 360 }}
      dismissable
      pt={{
        root: {
          style: {
            background: 'var(--tm-surface)',
            border: '1px solid var(--tm-border)',
            borderRadius: 'var(--tm-r-lg)',
            boxShadow: 'var(--tm-sh-lg)',
          },
        },
        content: { style: { padding: 6 } },
      }}
    >
      <div style={{ fontFamily: 'var(--tm-font)', padding: 4 }}>
        <SectionLabel>{t('sectionGenerate')}</SectionLabel>
        {languages.map((l) => (
          <ActionRow
            key={`gen-${l.code}`}
            id={`gen-${l.code}`}
            icon="sparkles"
            label={t('genMissingLang', { lang: l.name })}
            sub={t('genMissingSub', { count: missingByLang?.[l.code] ?? 0, code: l.code })}
            state={states[`gen-${l.code}`]}
            onRun={() => void runGenerateLang(l.code)}
          />
        ))}
        <ActionRow
          id="gen-all"
          icon="sparkles"
          label={t('genAll')}
          sub={t('genAllSub')}
          state={states['gen-all']}
          onRun={() => void runGenerateAll()}
        />
        <SectionLabel>{t('sectionAnalysis')}</SectionLabel>
        <ActionRow
          id="detect-shared"
          icon="layers"
          label={t('detectShared')}
          sub={t('detectSharedSub')}
          state={states['detect-shared']}
          onRun={() => void runDetectShared()}
        />
        <ActionRow
          id="detect-semantic"
          icon="layers"
          label={t('detectSemantic')}
          sub={t('detectSemanticSub')}
          state={states['detect-shared']}
          onRun={() => void runDetectShared()}
        />
        <ActionRow
          id="check-placeholders"
          icon="check"
          label={t('checkPlaceholders')}
          sub={t('checkPlaceholdersSub')}
          state={states['check-placeholders']}
          onRun={() => void runPlaceholders()}
        />
        <ActionRow
          id="check-lengths"
          icon="check"
          label={t('checkLengths')}
          sub={t('checkLengthsSub')}
          state={states['check-lengths']}
          onRun={() => void runLengths()}
        />
        <ActionRow
          id="check-glossary"
          icon="book"
          label={t('checkGlossary')}
          sub={t('checkGlossarySub')}
          state={states['check-glossary']}
          onRun={() => void runGlossary()}
        />
        <div style={{ borderTop: '1px solid var(--tm-border-light)' }} />
        <div style={{ padding: '6px 8px 2px' }}>
          <button
            type="button"
            onClick={() => setToneOpen((o) => !o)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              width: '100%',
              padding: '6px 4px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--tm-text-2)',
            }}
          >
            <Icon name="info" size={12} color="currentColor" />
            Check tone consistency
            <Icon
              name={toneOpen ? 'chevronUp' : 'chevronDown'}
              size={11}
              color="currentColor"
              style={{ marginLeft: 'auto' }}
            />
          </button>
          {toneOpen && (
            <div style={{ paddingLeft: 16, paddingBottom: 4 }}>
              {languages.length === 0 && (
                <div style={{ fontSize: 11, color: 'var(--tm-text-3)', padding: 6 }}>
                  No active languages.
                </div>
              )}
              {languages.map((l) => {
                const id = `check-tone-${l.code}`;
                const running = states[id]?.running ?? false;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void runToneForLang(l.code)}
                    disabled={running}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      width: '100%',
                      padding: '5px 4px',
                      background: 'none',
                      border: 'none',
                      cursor: running ? 'default' : 'pointer',
                      fontFamily: 'var(--tm-font)',
                      fontSize: 12,
                      color: 'var(--tm-text-2)',
                      borderRadius: 4,
                    }}
                  >
                    {running ? (
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          border: '2px solid var(--tm-ai)',
                          borderTopColor: 'transparent',
                          borderRadius: '50%',
                          animation: 'spin 0.7s linear infinite',
                        }}
                      />
                    ) : (
                      <Icon name="info" size={11} color="currentColor" />
                    )}
                    {l.name}
                    <span style={{ fontSize: 10, color: 'var(--tm-text-3)', marginLeft: 'auto' }}>
                      {l.code}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div style={{ borderTop: '1px solid var(--tm-border-light)', marginTop: 6 }} />
        <ActionRow
          id="run-all"
          icon="sparkles"
          label="Run all checks"
          sub="Placeholders + lengths + tone per active lang"
          state={states['run-all']}
          onRun={() => void runAll()}
        />
      </div>
    </OverlayPanel>
  );
});

function SectionLabel({ children }: { children: string }) {
  return (
    <div
      style={{
        padding: '8px 8px 4px',
        fontSize: 10,
        fontWeight: 700,
        color: 'var(--tm-text-3)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
      }}
    >
      {children}
    </div>
  );
}

interface ActionRowProps {
  id: string;
  icon: IconName;
  label: string;
  sub: string;
  state?: ActionState;
  onRun?: () => void;
  disabled?: boolean;
}

function ActionRow({ icon, label, sub, state, onRun, disabled }: ActionRowProps) {
  const running = state?.running ?? false;
  const doneAt = state?.doneAt;
  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        padding: '8px 8px',
        borderBottom: '1px solid var(--tm-border-light)',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: 6,
          background: 'var(--tm-ai-light)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon name={icon} size={13} color="var(--tm-ai)" />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text)' }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 1 }}>
          {sub}
          {doneAt && ` · last run ${new Date(doneAt).toLocaleTimeString()}`}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onRun?.()}
        disabled={disabled || running}
        style={{
          fontSize: 11,
          fontWeight: 600,
          padding: '4px 10px',
          minWidth: 64,
          borderRadius: 5,
          border: '1px solid var(--tm-border)',
          background: '#fff',
          color: 'var(--tm-text-2)',
          cursor: disabled || running ? 'default' : 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          justifyContent: 'center',
        }}
      >
        {running && (
          <span
            style={{
              width: 10,
              height: 10,
              border: '2px solid var(--tm-ai)',
              borderTopColor: 'transparent',
              borderRadius: '50%',
              display: 'inline-block',
              animation: 'spin 0.7s linear infinite',
            }}
          />
        )}
        {running ? 'Running' : 'Run'}
      </button>
    </div>
  );
}
