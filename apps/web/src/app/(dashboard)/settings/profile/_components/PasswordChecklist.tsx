'use client';

import { useTranslations } from 'next-intl';
import { PASSWORD_MIN_LENGTH, PASSWORD_REGEX_NUMBER, PASSWORD_REGEX_SYMBOL } from '@ga10/shared';

function Rule({ ok, label }: { ok: boolean; label: string }) {
  // Met → success green + check icon; unmet → muted, half-opacity info icon
  // (mirrors the prototype's PwCheck).
  return (
    <div
      className={`flex items-center gap-2 text-xs ${ok ? 'text-[var(--color-success)]' : 'text-[var(--color-muted)]'}`}
    >
      <i
        className={`pi ${ok ? 'pi-check-circle' : 'pi-info-circle opacity-50'}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

/** Live requirement checklist for the new-password field. */
export function PasswordChecklist({ password }: { password: string }) {
  const t = useTranslations('dashboardPages.settings.profile.pw');
  const rules = [
    { ok: password.length >= PASSWORD_MIN_LENGTH, label: t('ckLen') },
    { ok: PASSWORD_REGEX_NUMBER.test(password), label: t('ckDigit') },
    { ok: PASSWORD_REGEX_SYMBOL.test(password), label: t('ckSymbol') },
    { ok: password.length > 0 && password.length <= 255, label: t('ckMax') },
  ];
  return (
    <div
      aria-live="polite"
      className="grid grid-cols-1 gap-x-5 gap-y-2 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 sm:grid-cols-2"
    >
      {rules.map((r) => (
        <Rule key={r.label} ok={r.ok} label={r.label} />
      ))}
    </div>
  );
}
