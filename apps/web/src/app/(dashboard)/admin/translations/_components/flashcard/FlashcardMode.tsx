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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

  // Loading.
  if (!queue) {
    return (
      <div
        style={{
          minHeight: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--tm-bg)',
        }}
      >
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
      </div>
    );
  }

  // Empty queue (P0-1): nothing to fill / review. NEVER a blank card.
  if (initialQueueSize === 0) {
    const langLabel = `${targetLang.flag ?? ''} ${targetLang.name}`.trim();
    return (
      <div
        style={{
          minHeight: '100%',
          background: 'var(--tm-bg)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <FlashcardHeader mode={mode} targetLang={targetLang} onExit={onExit} t={t} />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <EmptyState
            icon={mode === 'fill' ? 'check' : 'eye'}
            title={mode === 'fill' ? t('emptyFillTitle') : t('emptyReviewTitle')}
            message={
              mode === 'fill'
                ? t('emptyFillMessage', { lang: langLabel })
                : t('emptyReviewMessage', { lang: langLabel })
            }
            action={
              <Btn variant="primary" icon="arrowRight" onClick={leave}>
                {t('goToDashboard')}
              </Btn>
            }
          />
        </div>
      </div>
    );
  }

  // Completion screen — only after working a NON-EMPTY queue.
  if (index >= queue.length) {
    return (
      <FlashcardCompletion
        mode={mode}
        targetLang={targetLang}
        savedCount={savedCount}
        skipped={skipped}
        onReviewSkipped={
          skipped.length > 0
            ? () => {
                // Re-queue the skipped items as a fresh non-empty session.
                const reQueue = queue.filter((q) => skipped.includes(q.keyPath));
                setQueue(reQueue);
                setInitialQueueSize(reQueue.length);
                setIndex(0);
                setSkipped([]);
                setSavedCount(0);
              }
            : undefined
        }
        onDone={leave}
      />
    );
  }

  const total = queue.length;
  const cur = queue[index];
  if (!cur) return null;

  return (
    <div
      style={{
        minHeight: '100%',
        background: 'var(--tm-bg)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <FlashcardHeader mode={mode} targetLang={targetLang} onExit={onExit} t={t} />

      <main
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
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
      </main>

      <footer
        style={{
          background: 'var(--tm-surface-2)',
          borderTop: '1px solid var(--tm-border)',
          padding: '14px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            minWidth: 220,
            flex: '1 1 220px',
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
            {t('progress', { current: index + 1, total })}
          </span>
          <div
            style={{ flex: 1, height: 6, background: 'var(--tm-border-light)', borderRadius: 99 }}
          >
            <div
              style={{
                width: `${((index + 1) / Math.max(1, total)) * 100}%`,
                height: '100%',
                borderRadius: 99,
                background: 'var(--tm-accent)',
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn variant="ghost" onClick={onSkip}>
            {t('skip')}
          </Btn>
          {mode === 'fill' && (
            <Btn
              variant="outline"
              icon="sparkles"
              onClick={() => void onGenerateAi()}
              loading={aiGenerating}
            >
              {t('generateWithAi')}
            </Btn>
          )}
          {mode === 'review' && (
            <>
              <Btn
                variant="outline"
                icon="sparkles"
                onClick={() => void onGenerateAi()}
                loading={aiGenerating}
              >
                {t('regenerate')}
              </Btn>
              <Btn
                variant="primary"
                icon="check"
                onClick={() => void onSaveAndNext()}
                loading={saving}
              >
                {t('acceptAsIs')}
              </Btn>
            </>
          )}
          {mode === 'fill' && (
            <Btn
              variant="primary"
              icon="arrowRight"
              onClick={() => void onSaveAndNext()}
              loading={saving}
            >
              {t('saveAndNext')}
            </Btn>
          )}
        </div>
      </footer>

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
    </div>
  );
}

function FlashcardHeader({
  mode,
  targetLang,
  onExit,
  t,
}: {
  mode: 'fill' | 'review';
  targetLang: { code: string; name: string; flag: string | null };
  onExit: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <header
      style={{
        background: 'var(--tm-surface)',
        borderBottom: '1px solid var(--tm-border)',
        padding: '14px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Btn variant="ghost" icon="chevronLeft" onClick={onExit}>
          {t('exit')}
        </Btn>
        <div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            {mode === 'fill' ? t('fillEyebrow') : t('reviewEyebrow')}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
            <span aria-hidden>{targetLang.flag ?? ''}</span> {targetLang.name}
          </div>
        </div>
      </div>
      <div className="tm-desktop-only" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <ShortcutHint mode={mode} t={t} />
      </div>
    </header>
  );
}

function ShortcutHint({
  mode,
  t,
}: {
  mode: 'fill' | 'review';
  t: ReturnType<typeof useTranslations>;
}) {
  const hints = useMemo(() => {
    const base = [
      { keys: '⌘↩', label: mode === 'fill' ? t('hintSave') : t('hintAccept') },
      { keys: '⌘.', label: t('hintSkip') },
    ];
    if (mode === 'fill') base.push({ keys: '⌘G', label: t('hintGenerate') });
    base.push({ keys: 'Esc', label: t('hintExit') });
    return base;
  }, [mode, t]);
  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        fontSize: 11,
        color: 'var(--tm-text-3)',
      }}
    >
      {hints.map((h) => (
        <span key={h.keys} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <kbd
            style={{
              fontFamily: 'var(--tm-mono)',
              fontSize: 10,
              padding: '1px 5px',
              border: '1px solid var(--tm-border)',
              borderRadius: 4,
              background: 'var(--tm-surface)',
              color: 'var(--tm-text-2)',
            }}
          >
            {h.keys}
          </kbd>
          {h.label}
        </span>
      ))}
      <Icon name="info" size={13} color="var(--tm-text-3)" />
    </div>
  );
}
