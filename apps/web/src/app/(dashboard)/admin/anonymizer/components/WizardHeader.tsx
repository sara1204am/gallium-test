'use client';

import { useTranslations } from 'next-intl';

interface StepProps {
  n: number;
  label: string;
  active: boolean;
  done: boolean;
  onClick?: () => void;
  disabled?: boolean;
}

function Step({ n, label, active, done, onClick, disabled }: StepProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="row"
      disabled={disabled}
      onClick={onClick}
      style={{ gap: 9, border: 'none', background: 'transparent', cursor: disabled ? 'default' : 'pointer', padding: 0 }}
    >
      <span
        style={{
          width: 26,
          height: 26,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          fontSize: 12.5,
          fontWeight: 700,
          background: active || done ? 'var(--primary)' : 'var(--surface-3)',
          color: active || done ? '#fff' : 'var(--text-subtle)',
          border: active ? 'none' : '1px solid var(--border)',
        }}
      >
        {done && !active ? <i className="pi pi-check" style={{ fontSize: 11 }} /> : n}
      </span>
      <span style={{ fontWeight: active ? 700 : 600, fontSize: 13.5, color: active ? 'var(--text)' : 'var(--text-muted)' }}>
        {label}
      </span>
    </button>
  );
}

export function WizardHeader({
  step,
  canStep2,
  onGoto,
}: {
  step: 1 | 2;
  canStep2: boolean;
  onGoto: (s: 1 | 2) => void;
}): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  return (
    <div className="row" style={{ gap: 14, marginBottom: 20 }}>
      <Step n={1} label={t('wizard.step1')} active={step === 1} done={step > 1} onClick={() => onGoto(1)} />
      <div style={{ flex: 1, height: 2, background: step > 1 ? 'var(--primary)' : 'var(--border)', borderRadius: 2, maxWidth: 80 }} />
      <Step
        n={2}
        label={t('wizard.step2')}
        active={step === 2}
        done={false}
        disabled={!canStep2}
        onClick={() => canStep2 && onGoto(2)}
      />
    </div>
  );
}
