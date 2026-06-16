'use client';

// Offline confirmation by typing the entity name (REQ-05/06/09, ADD-05). Live
// validation: neutral border while typing, green + check on a normalized match,
// red + helper text only after a blur/failed attempt. Reauth is impossible
// offline, so this is the degraded gate (see the strategy matrix).
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { namesMatch } from './normalize';

interface OfflineNameConfirmProps {
  /** The expected value to type (confirmationText ?? entityName). */
  expected: string;
  disabled: boolean;
  /** Reported whenever the match state flips. */
  onMatchChange: (matched: boolean) => void;
}

export function OfflineNameConfirm({ expected, disabled, onMatchChange }: OfflineNameConfirmProps) {
  const t = useTranslations('confirmModal');
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);

  const matched = namesMatch(value, expected);
  const showError = touched && value.length > 0 && !matched;

  function handleChange(next: string) {
    setValue(next);
    onMatchChange(namesMatch(next, expected));
  }

  const borderColor = matched
    ? 'var(--g-success)'
    : showError
      ? 'var(--g-danger)'
      : undefined;

  return (
    <div className="g-cad-field">
      <label htmlFor={inputId} className="g-cad-field-label">
        {t('offline.inputHint', { name: expected })}
      </label>
      <span className="p-input-icon-right">
        {matched ? (
          <i className="pi pi-check" style={{ color: 'var(--g-success)' }} aria-hidden="true" />
        ) : null}
        <InputText
          id={inputId}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => setTouched(true)}
          disabled={disabled}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="w-full"
          style={borderColor ? { borderColor } : undefined}
          aria-invalid={showError}
          aria-describedby={showError ? hintId : undefined}
        />
      </span>
      {showError ? (
        <small id={hintId} className="g-cad-status is-danger" role="alert">
          {t('offline.mismatch')}
        </small>
      ) : null}
    </div>
  );
}
