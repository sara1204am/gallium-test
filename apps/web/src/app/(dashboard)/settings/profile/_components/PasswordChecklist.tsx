'use client';

import { useTranslations } from 'next-intl';
import { PASSWORD_MIN_LENGTH, PASSWORD_REGEX_NUMBER, PASSWORD_REGEX_SYMBOL } from '@ga10/shared';

function Rule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-xs">
      <i
        className={`pi ${ok ? 'pi-check-circle text-[var(--color-primary)]' : 'pi-circle text-[var(--color-muted)]'}`}
        aria-hidden="true"
      />
      <span className={ok ? 'text-[var(--color-fg)]' : 'text-[var(--color-muted)]'}>{label}</span>
    </li>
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
    <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0 sm:grid-cols-2" aria-live="polite">
      {rules.map((r) => (
        <Rule key={r.label} ok={r.ok} label={r.label} />
      ))}
    </ul>
  );
}
