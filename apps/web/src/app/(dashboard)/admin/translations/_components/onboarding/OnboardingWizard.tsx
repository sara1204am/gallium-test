'use client';

/**
 * OnboardingWizard (FR-UX-05). 4-step non-dismissible Dialog. Shows once per
 * browser. Persists "done" in `localStorage.ga10_tm_onboarding_done = 'true'`.
 *
 * Mount via <OnboardingGate>, which gates on bootstrapCompleted + the flag.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'primereact/dialog';
import { Btn, Icon, StepDots } from '../ui';
import {
  listLanguages,
  type LanguageCoverageRow,
} from '@/lib/api/translations';

const DONE_KEY = 'ga10_tm_onboarding_done';

export interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  /** Opens the DocsSidebar — emitted via the `tm:open-docs` window event. */
  onOpenDocs?: () => void;
}

const STEPS = ['Welcome', 'Your translations', 'Draft → Publish', 'You’re ready'];

export function OnboardingWizard({ open, onClose, onOpenDocs }: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [langs, setLangs] = useState<LanguageCoverageRow[] | null>(null);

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

  const persistDone = () => {
    if (typeof window !== 'undefined') window.localStorage.setItem(DONE_KEY, 'true');
  };

  const onSkip = () => {
    persistDone();
    onClose();
  };

  const onStartEditing = () => {
    persistDone();
    onClose();
    router.push('/admin/translations');
  };

  const onFillMissing = () => {
    persistDone();
    onClose();
    // Find the most-incomplete non-base active language; fall back to en/first.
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
  };

  const onReadDocs = () => {
    persistDone();
    onClose();
    if (onOpenDocs) onOpenDocs();
    else if (typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent('tm:open-docs'));
  };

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
    >
      <div
        style={{
          fontFamily: 'var(--tm-font)',
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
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
            Translation Manager · Setup
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: 'var(--tm-text)' }}>
            {STEPS[step]}
          </h2>
        </header>

        <div style={{ padding: '14px 24px 18px', minHeight: 240 }}>
          {step === 0 && (
            <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--tm-text-2)' }}>
              Translation Manager stores all your UI strings in one place. Changes are saved as
              drafts until you publish.
            </p>
          )}
          {step === 1 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 12px' }}>
                Here’s where your translations stand right now. You can fill missing values with
                the flashcard mode, or use AI to draft them.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(langs ?? []).map((l) => (
                  <LangCoverageRow key={l.language.id} row={l} />
                ))}
                {langs && langs.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
                    No active languages yet. Add some from the Languages tab.
                  </div>
                )}
                {!langs && (
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>Loading…</div>
                )}
              </div>
            </div>
          )}
          {step === 2 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 14px' }}>
                Every change you make is a draft. Nothing is visible to your users until you click
                Publish.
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
                <FlowStep icon="pencil" label="Edit" />
                <FlowArrow />
                <FlowStep icon="fileText" label="Draft" />
                <FlowArrow />
                <FlowStep icon="publish" label="Publish" tone="publish" />
                <FlowArrow />
                <FlowStep icon="users" label="Users see changes" />
              </div>
            </div>
          )}
          {step === 3 && (
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--tm-text-2)', margin: '0 0 14px' }}>
                That’s the basics. Pick a starting point:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Btn variant="primary" icon="pencil" onClick={onStartEditing}>
                  Start editing
                </Btn>
                <Btn variant="outline" icon="sparkles" onClick={onFillMissing}>
                  Fill missing translations
                </Btn>
                <Btn variant="outline" icon="book" onClick={onReadDocs}>
                  Read the docs
                </Btn>
              </div>
            </div>
          )}
        </div>

        <StepDots current={step} total={STEPS.length} />

        <footer
          style={{
            padding: '14px 20px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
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
            Skip setup
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <Btn variant="ghost" icon="chevronLeft" onClick={() => setStep((s) => s - 1)}>
                Back
              </Btn>
            )}
            {step < STEPS.length - 1 && (
              <Btn variant="primary" icon="arrowRight" onClick={() => setStep((s) => s + 1)}>
                Next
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
      <span style={{ width: 30, fontSize: 16 }}>{row.language.flag ?? ''}</span>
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
