'use client';

/**
 * Flashcard mode (FR-UX-02 / FR-UX-15).
 *
 * Two modes share this component:
 *   - `fill` — queue = keys with no value for `targetLang`.
 *   - `review` — queue = keys with `needsReview && isAiGenerated` for `targetLang`.
 *
 * States (P0-1):
 *   - loading      — queue not yet built.
 *   - empty        — queue built but had ZERO items → EmptyState ("all caught
 *                    up" / "nothing to review"). Never a blank card.
 *   - working      — render the card.
 *   - completion   — only reachable after working a NON-EMPTY queue.
 *
 * Keyboard shortcuts (registered on the wrapper):
 *   Cmd/Ctrl+↩    — Save & next (or Accept-as-is in review)
 *   Cmd/Ctrl+.    — Skip
 *   Cmd/Ctrl+G    — Generate with AI (fill mode)
 *   Esc           — exit (confirm modal if dirty)
 * Shortcuts are SUSPENDED while the discard-changes ConfirmDialog is open so it
 * owns Escape/focus (P2-8).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AIConfigurationError,
  aiGenerateOne,
  getKey,
  listKeys,
  updateKey,
  type ApiKey,
} from '@/lib/api/translations';
import { FlashcardCard } from './FlashcardCard';
import { FlashcardCompletion } from './FlashcardCompletion';
import { EmptyState } from '../empty-states/EmptyState';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { Btn, Icon } from '../ui';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

export interface FlashcardModeProps {
  mode: 'fill' | 'review';
  targetLang: { code: string; name: string; flag: string | null };
  baseLang: { code: string; name: string; flag: string | null };
}

interface QueueItem {
  keyId: string;
  keyPath: string;
  description: string | null;
  baseValue: string;
  preFilledValue: string;
  isAiPreFilled: boolean;
  aiConfidence: number | null;
}

export function FlashcardMode({ mode, targetLang, baseLang }: FlashcardModeProps) {
  const t = useTranslations('translationManager.flashcard');
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  /** Length of the queue we originally loaded — distinguishes "empty" (0) from
   * "completed a non-empty queue". Reset when re-queueing skipped items. */
  const [initialQueueSize, setInitialQueueSize] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [resolved, setResolved] = useState<Record<string, 'saved' | 'skipped'>>({});
  const [aiGenerating, setAiGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [isAiFromInline, setIsAiFromInline] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Build the queue.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await listKeys(
          mode === 'fill'
            ? { pageSize: 500, missingLang: targetLang.code }
            : { pageSize: 500, needsReview: true, needsReviewLang: targetLang.code },
        );
        if (cancelled) return;
        const items: QueueItem[] = [];
        for (const k of res.keys) {
          const base = k.values[baseLang.code]?.value ?? '';
          if (!base) continue;
          const tgt = k.values[targetLang.code];
          const preFilled = mode === 'review' ? (tgt?.value ?? '') : '';
          items.push({
            keyId: k.id,
            keyPath: k.keyPath,
            description: k.description,
            baseValue: base,
            preFilledValue: preFilled,
            isAiPreFilled: Boolean(tgt?.isAiGenerated),
            aiConfidence: tgt?.aiConfidence ?? null,
          });
        }
        setQueue(items);
        setInitialQueueSize(items.length);
      } catch (e) {
        toastRef.current?.show({
          severity: 'error',
          summary: t('loadFailed'),
          detail: e instanceof Error ? e.message : t('unknownError'),
          life: 4000,
        });
        setQueue([]);
        setInitialQueueSize(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, targetLang.code, baseLang.code, toastRef, t]);

  // When index changes, seed the draft.
  useEffect(() => {
    if (!queue || index >= queue.length) return;
    const cur = queue[index];
    if (!cur) return;
    setDraft(cur.preFilledValue);
    setDirty(false);
    setIsAiFromInline(false);
    // Focus textarea after render.
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [queue, index]);

  const persist = useCallback(
    async (value: string, opts: { isAi: boolean; clearNeedsReview: boolean }) => {
      if (!queue) return;
      const cur = queue[index];
      if (!cur) return;
      const trimmed = value.trim();
      // Read the existing key so we can submit the full values map (PUT replaces).
      const existing: ApiKey = await getKey(cur.keyId);
      const valuesPayload: Record<
        string,
        {
          value: string;
          isAiGenerated?: boolean;
          needsReview?: boolean;
          aiConfidence?: number | null;
        }
      > = {};
      for (const [code, v] of Object.entries(existing.values)) {
        valuesPayload[code] = {
          value: v.value,
          isAiGenerated: v.isAiGenerated,
          aiConfidence: v.aiConfidence,
          needsReview: v.needsReview,
        };
      }
      valuesPayload[targetLang.code] = {
        value: trimmed,
        isAiGenerated: opts.isAi,
        aiConfidence: opts.isAi ? (cur.aiConfidence ?? null) : null,
        needsReview: opts.clearNeedsReview
          ? false
          : (valuesPayload[targetLang.code]?.needsReview ?? false),
      };
      await updateKey(cur.keyId, { values: valuesPayload });
    },
    [queue, index, targetLang.code],
  );

  const onSaveAndNext = useCallback(async () => {
    if (!queue || index >= queue.length) return;
    if (saving) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      toastRef.current?.show({
        severity: 'warn',
        summary: t('emptyTitle'),
        detail: t('emptyDetail'),
        life: 2000,
      });
      return;
    }
    setSaving(true);
    try {
      await persist(trimmed, { isAi: isAiFromInline, clearNeedsReview: true });
      setSavedCount((c) => c + 1);
      const k = queue[index];
      if (k) setResolved((r) => ({ ...r, [k.keyId]: 'saved' }));
      setIndex((i) => i + 1);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('saveFailed'),
        detail: e instanceof Error ? e.message : t('unknownError'),
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  }, [queue, index, draft, isAiFromInline, persist, saving, toastRef, t]);

  const onSkip = useCallback(() => {
    if (!queue || index >= queue.length) return;
    const cur = queue[index];
    if (!cur) return;
    setSkipped((s) => [...s, cur.keyPath]);
    setResolved((r) => ({ ...r, [cur.keyId]: 'skipped' }));
    setIndex((i) => i + 1);
  }, [queue, index]);

  const onGenerateAi = useCallback(async () => {
    if (!queue || index >= queue.length || aiGenerating) return;
    const cur = queue[index];
    if (!cur) return;
    setAiGenerating(true);
    try {
      const out = await aiGenerateOne({
        keyId: cur.keyId,
        targetLang: targetLang.code,
      });
      setDraft(out.translation);
      setIsAiFromInline(true);
      setDirty(true);
      toastRef.current?.show({
        severity: 'success',
        summary: t('aiReadyTitle'),
        detail: t('aiReadyDetail', { confidence: Math.round(out.confidence * 100) }),
        life: 2000,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: t('aiNotConfiguredTitle'),
          detail: t('aiNotConfiguredDetail'),
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: t('aiFailed'),
          detail: e instanceof Error ? e.message : t('unknownError'),
          life: 4000,
        });
      }
    } finally {
      setAiGenerating(false);
    }
  }, [queue, index, targetLang.code, aiGenerating, toastRef, t]);

  const leave = useCallback(() => {
    router.push('/admin/translations');
  }, [router]);

  const onExit = useCallback(() => {
    if (dirty) {
      setConfirmExitOpen(true);
      return;
    }
    leave();
  }, [dirty, leave]);

  // Keyboard shortcuts — suspended while the confirm modal owns the keyboard.
  useEffect(() => {
    if (confirmExitOpen) return;
    const handler = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
        return;
      }
      if (meta && e.key === 'Enter') {
        e.preventDefault();
        void onSaveAndNext();
        return;
      }
      if (meta && e.key === '.') {
        e.preventDefault();
        onSkip();
        return;
      }
      if (meta && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        if (mode === 'fill') void onGenerateAi();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mode, onExit, onSaveAndNext, onSkip, onGenerateAi, confirmExitOpen]);

  const total = queue?.length ?? 0;
  const resolvedCount = queue ? queue.filter((q) => resolved[q.keyId]).length : 0;
  const targetLabel = targetLang.name;
  const switchMode = (m: 'fill' | 'review') => {
    if (m !== mode) router.push(`?mode=${m}`);
  };

  const chrome = (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 12,
        padding: '18px 0',
        flexWrap: 'wrap',
      }}
    >
      <div>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
          {t('flashcardsTitle')} · {targetLabel}
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--tm-text-2)' }}>
          {mode === 'fill' ? t('subtitleFill') : t('subtitleReview')}
        </p>
      </div>
      <div
        role="group"
        aria-label={t('modeToggleAria')}
        style={{
          display: 'inline-flex',
          padding: 3,
          gap: 2,
          background: 'var(--tm-surface-2)',
          border: '1px solid var(--tm-border)',
          borderRadius: 9,
        }}
      >
        {(['fill', 'review'] as const).map((m) => {
          const on = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              aria-pressed={on}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 14px',
                fontSize: 13,
                fontWeight: 600,
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                fontFamily: 'var(--tm-font)',
                color: on ? 'var(--tm-text)' : 'var(--tm-text-2)',
                background: on ? 'var(--tm-surface)' : 'transparent',
                boxShadow: on ? 'var(--tm-sh-sm)' : 'none',
              }}
            >
              <Icon name={m === 'fill' ? 'pencil' : 'eye'} size={15} color="currentColor" />
              {m === 'fill' ? t('modeFill') : t('modeReview')}
            </button>
          );
        })}
      </div>
    </div>
  );

  const wrap = (children: ReactNode) => (
    <div style={{ background: 'var(--tm-bg)', minHeight: '100%', padding: '0 20px 24px' }}>
      {chrome}
      {children}
    </div>
  );

  // Loading.
  if (!queue) {
    return wrap(
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80 }}>
        <span
          role="status"
          aria-label={t('loading')}
          style={{
            width: 32,
            height: 32,
            border: '3px solid var(--tm-accent)',
            borderTopColor: 'transparent',
            borderRadius: '50%',
            animation: 'spin 0.7s linear infinite',
          }}
        />
      </div>,
    );
  }

  // Empty queue.
  if (initialQueueSize === 0) {
    return wrap(
      <EmptyState
        icon={mode === 'fill' ? 'check' : 'eye'}
        title={mode === 'fill' ? t('emptyFillTitle') : t('emptyReviewTitle')}
        message={
          mode === 'fill'
            ? t('emptyFillMessage', { lang: targetLang.name })
            : t('emptyReviewMessage', { lang: targetLang.name })
        }
        action={
          <Btn variant="primary" icon="arrowRight" onClick={leave}>
            {t('goToDashboard')}
          </Btn>
        }
      />,
    );
  }

  // Completion.
  if (index >= queue.length) {
    return wrap(
      <FlashcardCompletion
        mode={mode}
        targetLang={targetLang}
        savedCount={savedCount}
        skipped={skipped}
        onReviewSkipped={
          skipped.length > 0
            ? () => {
                const reQueue = queue.filter((q) => skipped.includes(q.keyPath));
                setQueue(reQueue);
                setInitialQueueSize(reQueue.length);
                setIndex(0);
                setSkipped([]);
                setSavedCount(0);
                setResolved({});
              }
            : undefined
        }
        onDone={leave}
      />,
    );
  }

  const cur = queue[index];
  if (!cur) return null;

  return wrap(
    <div
      className="tm-flashcard-grid"
      style={{ display: 'grid', gridTemplateColumns: '262px 1fr', gap: 18, alignItems: 'start' }}
    >
      {/* jumpable queue rail */}
      <div
        style={{
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '13px 15px', borderBottom: '1px solid var(--tm-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--tm-text)' }}>
              {mode === 'fill' ? t('railMissing', { lang: targetLabel }) : t('railReview')}
            </span>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--tm-text-2)',
                background: 'var(--tm-surface-2)',
                border: '1px solid var(--tm-border)',
                borderRadius: 7,
                padding: '2px 8px',
              }}
            >
              {resolvedCount}/{total}
            </span>
          </div>
          <div
            style={{
              marginTop: 9,
              height: 5,
              borderRadius: 99,
              background: 'var(--tm-border-light)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${(resolvedCount / Math.max(1, total)) * 100}%`,
                height: '100%',
                background: 'var(--tm-accent)',
                transition: 'width 0.3s',
              }}
            />
          </div>
        </div>
        <div className="tm-scroll" style={{ maxHeight: 420, overflowY: 'auto', padding: 6 }}>
          {queue.map((q, i) => {
            const st = resolved[q.keyId];
            const isCur = i === index;
            const leaf = q.keyPath.split('.').slice(-1)[0];
            const ns = q.keyPath.split('.').slice(0, -1).join('.');
            return (
              <button
                key={q.keyId}
                type="button"
                onClick={() => setIndex(i)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 10px',
                  borderRadius: 9,
                  marginBottom: 2,
                  cursor: 'pointer',
                  fontFamily: 'var(--tm-font)',
                  background: isCur ? 'var(--tm-accent-tint)' : 'transparent',
                  border: `1px solid ${isCur ? 'var(--tm-accent)' : 'transparent'}`,
                }}
              >
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 99,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background:
                      st === 'saved'
                        ? 'var(--tm-success-light)'
                        : st === 'skipped'
                          ? 'var(--tm-border-light)'
                          : 'var(--tm-surface-2)',
                    border: st ? 'none' : '1.5px solid var(--tm-border)',
                    color: st === 'saved' ? 'var(--tm-success)' : 'var(--tm-text-3)',
                  }}
                >
                  {st === 'saved' ? (
                    <Icon name="check" size={12} color="currentColor" />
                  ) : st === 'skipped' ? (
                    <Icon name="skip" size={12} color="currentColor" />
                  ) : (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: isCur ? 'var(--tm-accent)' : 'var(--tm-text-3)',
                      }}
                    >
                      {i + 1}
                    </span>
                  )}
                </span>
                <span style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                  <span
                    style={{
                      display: 'block',
                      fontFamily: 'var(--tm-mono)',
                      fontSize: 12,
                      fontWeight: 600,
                      color: isCur ? 'var(--tm-accent)' : 'var(--tm-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {leaf}
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontFamily: 'var(--tm-mono)',
                      fontSize: 10.5,
                      color: 'var(--tm-text-3)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {ns}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* card + actions */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <FlashcardCard
          ref={textareaRef}
          mode={mode}
          item={cur}
          baseLang={baseLang}
          targetLang={targetLang}
          draft={draft}
          aiGenerating={aiGenerating}
          onDraftChange={(v) => {
            setDraft(v);
            setDirty(true);
            setIsAiFromInline(false);
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginTop: 12,
            flexWrap: 'wrap',
          }}
        >
          <Btn variant="ghost" icon="skip" onClick={onSkip}>
            {t('skip')}
          </Btn>
          <div style={{ flex: 1 }} />
          <Btn
            variant="ghost"
            icon="sparkles"
            onClick={() => void onGenerateAi()}
            loading={aiGenerating}
            style={{ color: 'var(--tm-ai)' }}
          >
            {mode === 'fill' ? t('generateWithAi') : t('regenerate')}
          </Btn>
          <Btn
            variant="primary"
            icon={mode === 'fill' ? 'cornerDownLeft' : 'check'}
            onClick={() => void onSaveAndNext()}
            loading={saving}
          >
            {mode === 'fill' ? t('saveAndNext') : t('acceptAsIs')}
          </Btn>
        </div>
      </div>

      <ConfirmDialog
        open={confirmExitOpen}
        title={t('discardTitle')}
        body={t('discardBody')}
        confirmLabel={t('discardConfirm')}
        cancelLabel={t('discardCancel')}
        variant="primary"
        onConfirm={() => {
          setConfirmExitOpen(false);
          leave();
        }}
        onClose={() => setConfirmExitOpen(false)}
      />
    </div>,
  );
}
