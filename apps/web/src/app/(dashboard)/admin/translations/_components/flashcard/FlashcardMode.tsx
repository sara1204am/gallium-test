'use client';

/**
 * Flashcard mode (FR-UX-02 / FR-UX-15).
 *
 * Two modes share this component:
 *   - `fill` — queue = keys with no value for `targetLang`.
 *   - `review` — queue = keys with `needsReview && isAiGenerated` for `targetLang`.
 *
 * Keyboard shortcuts (registered on the wrapper):
 *   Tab          — focus textarea
 *   Cmd/Ctrl+↩    — Save & next (or Accept-as-is in review)
 *   Cmd/Ctrl+.    — Skip
 *   Cmd/Ctrl+G    — Generate with AI (fill mode)
 *   Esc          — exit (confirm if dirty)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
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
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [isAiFromInline, setIsAiFromInline] = useState(false);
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
      } catch (e) {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Failed to load queue',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
        setQueue([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, targetLang.code, baseLang.code, toastRef]);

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
      const valuesPayload: Record<string, { value: string; isAiGenerated?: boolean; needsReview?: boolean; aiConfidence?: number | null }> = {};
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
        aiConfidence: opts.isAi ? cur.aiConfidence ?? null : null,
        needsReview: opts.clearNeedsReview ? false : valuesPayload[targetLang.code]?.needsReview ?? false,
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
        summary: 'Empty translation',
        detail: 'Enter a value or use Skip.',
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
        summary: 'Save failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  }, [queue, index, draft, isAiFromInline, persist, saving, toastRef]);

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
        summary: 'AI translation ready',
        detail: `Confidence ${(out.confidence * 100).toFixed(0)}%`,
        life: 2000,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set ANTHROPIC_API_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'AI failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
      }
    } finally {
      setAiGenerating(false);
    }
  }, [queue, index, targetLang.code, aiGenerating, toastRef]);

  const onExit = useCallback(() => {
    if (dirty && !window.confirm('You have unsaved changes. Leave anyway?')) return;
    router.push('/admin/translations');
  }, [dirty, router]);

  // Keyboard shortcuts.
  useEffect(() => {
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
  }, [mode, onExit, onSaveAndNext, onSkip, onGenerateAi]);

  // Completion screen.
  if (queue && index >= queue.length) {
    return (
      <FlashcardCompletion
        mode={mode}
        targetLang={targetLang}
        savedCount={savedCount}
        skipped={skipped}
        onReviewSkipped={() => {
          // Re-queue the skipped items.
          const reQueue = queue.filter((q) => skipped.includes(q.keyPath));
          setQueue(reQueue);
          setIndex(0);
          setSkipped([]);
          setSavedCount(0);
        }}
        onDone={() => router.push('/admin/translations')}
      />
    );
  }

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
      <header
        style={{
          background: '#fff',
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
            Exit
          </Btn>
          <div>
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {mode === 'fill' ? 'Fill missing' : 'Translate & review'}
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
              {targetLang.flag ?? ''} {targetLang.name}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <ShortcutHint />
        </div>
      </header>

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
          background: '#fff',
          borderTop: '1px solid var(--tm-border)',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 220 }}>
          <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
            {index + 1} of {total}
          </span>
          <div style={{ flex: 1, height: 6, background: 'var(--tm-border-light)', borderRadius: 99 }}>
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
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn variant="ghost" onClick={onSkip}>
            Skip
          </Btn>
          {mode === 'fill' && (
            <Btn variant="outline" icon="sparkles" onClick={() => void onGenerateAi()} loading={aiGenerating}>
              Generate with AI
            </Btn>
          )}
          {mode === 'review' && (
            <>
              <Btn variant="outline" icon="sparkles" onClick={() => void onGenerateAi()} loading={aiGenerating}>
                Regenerate
              </Btn>
              <Btn
                variant="primary"
                icon="check"
                onClick={() => void onSaveAndNext()}
                loading={saving}
              >
                Accept as-is →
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
              Save & next
            </Btn>
          )}
        </div>
      </footer>
    </div>
  );
}

function ShortcutHint() {
  const hints = useMemo(
    () => [
      { keys: '⌘↩', label: 'Save & next' },
      { keys: '⌘.', label: 'Skip' },
      { keys: '⌘G', label: 'Generate' },
      { keys: 'Esc', label: 'Exit' },
    ],
    [],
  );
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 11, color: 'var(--tm-text-3)' }}>
      {hints.map((h) => (
        <span key={h.keys} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <kbd
            style={{
              fontFamily: 'var(--tm-mono)',
              fontSize: 10,
              padding: '1px 5px',
              border: '1px solid var(--tm-border)',
              borderRadius: 4,
              background: '#fff',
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
