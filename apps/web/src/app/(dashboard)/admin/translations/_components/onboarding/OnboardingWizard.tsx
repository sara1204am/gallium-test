'use client';

/**
 * OnboardingWizard (FR-UX-05). 4-step non-dismissible Dialog. Shows once per
 * browser. Mounted by <OnboardingGate>, which gates on bootstrapCompleted +
 * the shared `storage.ts` flags.
 *
 * Persistence (P1-5):
 *   - "Skip setup" → `suppressOnboarding()` — kills the wizard AND every
 *     spotlight tip, persisted, so nothing can paint after a reload.
 *   - Normal completion CTAs (Start editing / Fill / Docs) → `markOnboardingDone()`
 *     only, so first-time spotlight tips still teach the user.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Btn, Icon, StepDots } from '../ui';
import { markOnboardingDone, suppressOnboarding } from './storage';
import {
  listLanguages,
  type LanguageCoverageRow,
} from '@/lib/api/translations';

export interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  /** Opens the DocsSidebar — emitted via the `tm:open-docs` window event. */
  onOpenDocs?: () => void;
}

const STEP_COUNT = 4;

export function OnboardingWizard({ open, onClose, onOpenDocs }: OnboardingWizardProps) {
  const t = useTranslations('translationManager.onboarding');
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<LanguageCoverageRow[] | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const stepTitles = [
    t('step0Title'),
    t('step1Title'),
    t('step2Title'),
    t('step3Title'),
  ];

  // Reload language coverage when entering step 2.
  useEffect(() => {
    if (!open || step !== 1) return;
    let cancel = false;
    void (async () => {
      try {
        const res = await listLanguages();
        if (!cancel) setLangs(res.languages);
      } catch {
        if (!cancel) setLangs([]);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [open, step]);

  // Focus trap: keep Tab cycling inside the dialog; focus the panel on open.
  useEffect(() => {
    if (!open) return;
    const node = panelRef.current;
    if (!node) return;
    requestAnimationFrame(() => {
      const focusables = node.querySelectorAll<HTMLElement>(
        'button, [href], input, textarea, [tabindex]:not([tabindex="-1"])',
      );
      (focusables[0] ?? node).focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const focusables = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button, [href], input, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('disabled'));
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (e.shiftKey && activeEl === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && activeEl === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [open, step]);

  // The wizard is non-dismissible (no Esc/scrim close); "Skip setup" is the
  // only exit that suppresses the entire first-run experience.
  const onSkip = useCallback(() => {
    suppressOnboarding();
    onClose();
  }, [onClose]);

  const onStartEditing = useCallback(() => {
    markOnboardingDone();
    onClose();
    router.push('/admin/translations');
  }, [onClose, router]);

  const onFillMissing = useCallback(() => {
    markOnboardingDone();
    onClose();
    // Find the most-incomplete non-base active language; fall back to first.
    const candidates = (langs ?? []).filter((l) => l.language.isActive && !l.language.isBase);
    let target = candidates[0]?.language.code;
    let lowest = 100;
    for (const l of candidates) {
      if (l.coverage < lowest) {
        lowest = l.coverage;
        target = l.language.code;
      }
    }
    if (target) router.push(`/admin/translations/fill/${target}`);
    else router.push('/admin/translations');
  }, [langs, onClose, router]);

  const onReadDocs = useCallback(() => {
    markOnboardingDone();
    onClose();
    if (onOpenDocs) onOpenDocs();
    else if (typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent('tm:open-docs'));
  }, [onClose, onOpenDocs]);

  return (
    <Dialog
      visible={open}
      closable={false}
      modal
      dismissableMask={false}
      onHide={() => {
        /* non-dismissible — Esc / scrim ignored */
      }}
      style={{ width: 'min(520px, 92vw)' }}
      contentStyle={{ padding: 0, borderRadius: 12, overflow: 'hidden' }}
      headerStyle={{ display: 'none' }}
      showHeader={false}
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        style={{
          fontFamily: 'var(--tm-font)',
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
          outline: 'none',
        }}
      >
        <header style={{ padding: '18px 24px 0' }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              marginBottom: 6,
            }}
          >
            {t('eyebrow')}
          </div>
          <h2 id={titleId} style={{ margin: 0, fontSize: 20, fontWeight: 700, color: 'var(--tm-text)' }}>
            {stepTitles[step]}
          </h2>
        </header>

        <div style={{ padding: '14px 24px 18px', minHeight: 240 }}>
          {step === 0 && (
            <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--tm-text-2)' }}>
              {t('step0Body')}
            </p>
          )}
          {step === 1 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 12px' }}>
                {t('step1Body')}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(langs ?? []).map((l) => (
                  <LangCoverageRow key={l.language.id} row={l} />
                ))}
                {langs && langs.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
                    {t('noLanguages')}
                  </div>
                )}
                {!langs && (
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('loading')}</div>
                )}
              </div>
            </div>
          )}
          {step === 2 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 14px' }}>
                {t('step2Body')}
              </p>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  background: 'var(--tm-bg)',
                  border: '1px solid var(--tm-border-light)',
                  borderRadius: 10,
                  padding: '14px 12px',
                }}
              >
                <FlowStep icon="pencil" label={t('flowEdit')} />
                <FlowArrow />
                <FlowStep icon="fileText" label={t('flowDraft')} />
                <FlowArrow />
                <FlowStep icon="publish" label={t('flowPublish')} tone="publish" />
                <FlowArrow />
                <FlowStep icon="users" label={t('flowUsers')} />
              </div>
            </div>
          )}
          {step === 3 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 14px' }}>
                {t('step3Body')}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Btn variant="primary" icon="pencil" onClick={onStartEditing}>
                  {t('startEditing')}
                </Btn>
                <Btn variant="outline" icon="sparkles" onClick={onFillMissing}>
                  {t('fillMissing')}
                </Btn>
                <Btn variant="outline" icon="book" onClick={onReadDocs}>
                  {t('readDocs')}
                </Btn>
              </div>
            </div>
          )}
        </div>

        <StepDots current={step} total={STEP_COUNT} />

        <footer
          style={{
            padding: '14px 20px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={onSkip}
            style={{
              fontSize: 12,
              color: 'var(--tm-text-3)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              fontFamily: 'inherit',
            }}
          >
            {t('skipSetup')}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <Btn variant="ghost" icon="chevronLeft" onClick={() => setStep((s) => s - 1)}>
                {t('back')}
              </Btn>
            )}
            {step < STEP_COUNT - 1 && (
              <Btn variant="primary" icon="arrowRight" onClick={() => setStep((s) => s + 1)}>
                {t('next')}
              </Btn>
            )}
          </div>
        </footer>
      </div>
    </Dialog>
  );
}

function LangCoverageRow({ row }: { row: LanguageCoverageRow }) {
  const pct = Math.round(row.coverage);
  const color = pct >= 95 ? '#22c55e' : pct >= 70 ? '#f59e0b' : '#ef4444';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: 30, fontSize: 16 }} aria-hidden>
        {row.language.flag ?? ''}
      </span>
      <span
        style={{
          width: 90,
          fontSize: 12,
          color: 'var(--tm-text-2)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {row.language.name}
      </span>
      <div style={{ flex: 1, height: 6, background: 'var(--tm-border-light)', borderRadius: 99 }}>
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            borderRadius: 99,
            background: color,
            transition: 'width 0.2s',
          }}
        />
      </div>
      <span style={{ width: 40, textAlign: 'right', fontSize: 11, color: 'var(--tm-text-3)' }}>
        {pct}%
      </span>
    </div>
  );
}

function FlowStep({
  icon,
  label,
  tone,
}: {
  icon: 'pencil' | 'fileText' | 'publish' | 'users';
  label: string;
  tone?: 'publish';
}) {
  const isPub = tone === 'publish';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 1 }}>
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          background: isPub ? '#d95220' : '#fff',
          color: isPub ? '#fff' : 'var(--tm-text-2)',
          border: isPub ? 'none' : '1px solid var(--tm-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={14} color="currentColor" />
      </div>
      <span style={{ fontSize: 10, color: 'var(--tm-text-3)', textAlign: 'center' }}>{label}</span>
    </div>
  );
}

function FlowArrow() {
  return (
    <span aria-hidden style={{ color: 'var(--tm-text-3)' }}>
      <Icon name="arrowRight" size={12} color="var(--tm-text-3)" />
    </span>
  );
}
