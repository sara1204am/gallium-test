'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { me, type AuthUser } from '@/lib/api/auth';
import { updateProfile, setPreference, completeWelcome } from '@/lib/api/user';
import { setLocaleCookie } from '@/lib/actions/locale';

const LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'pt', label: 'Português' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'ar', label: 'العربية' },
] as const;

type LangCode = (typeof LANGUAGES)[number]['code'];

export function WelcomeWizard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('welcome');

  const [user, setUser] = useState<AuthUser | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  // Step 2 field
  const [lang, setLang] = useState<LangCode>('es');

  // Step 3 field — office selection (only shown when user has >1 office)
  const [selectedOffice, setSelectedOffice] = useState('');

  const STEPS = [
    { title: t('stepProfileTitle'), sub: t('stepProfileSub') },
    { title: t('stepLanguageTitle'), sub: t('stepLanguageSub') },
    ...(user && user.officeIds.length > 1
      ? [{ title: t('stepOfficeTitle'), sub: t('stepOfficeSub') }]
      : []),
    { title: t('stepDoneTitle'), sub: t('stepDoneSub') },
  ];

  const totalSteps = STEPS.length;
  const isLast = step === totalSteps - 1;

  useEffect(() => {
    me().then((r) => {
      setUser(r.user);
      setFirstName(r.user.firstName ?? '');
      setLastName(r.user.lastName ?? '');
      if (r.user.officeIds.length > 0) setSelectedOffice(r.user.officeIds[0] ?? '');
    }).catch(() => {});
  }, []);

  async function onNext() {
    setError(null);

    if (step === 0) {
      // Save display name
      if (!firstName.trim()) { setError(t('firstNameRequired')); return; }
      setBusy(true);
      try {
        await updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() || undefined });
      } catch {
        setError(t('errorSaveName'));
        setBusy(false);
        return;
      }
      setBusy(false);
    }

    if (step === 1) {
      // Save language preference
      setBusy(true);
      try {
        await setLocaleCookie(lang);
        await setPreference('language', lang);
        router.refresh();
      } catch {
        // non-fatal — continue
      }
      setBusy(false);
    }

    if (!isLast) {
      setStep((s) => s + 1);
      return;
    }

    // Final step — mark wizard complete
    setBusy(true);
    try {
      await completeWelcome();
      // refetchQueries (not invalidateQueries) waits for the fresh ['me'] data
      // to land in cache before navigating. invalidateQueries only marks the
      // entry as stale; home-client.tsx would mount with the stale
      // firstLoginCompletedAt: null still cached and immediately bounce back
      // here before the background refetch could complete.
      await queryClient.refetchQueries({ queryKey: ['me'] });
      router.replace('/');
    } catch {
      setError(t('errorComplete'));
      setBusy(false);
    }
  }

  const hasOfficeStep = user && user.officeIds.length > 1;
  const officeStepIndex = hasOfficeStep ? 2 : -1;

  const current = STEPS[step];

  return (
    <div style={styles.card}>
      {/* Progress dots */}
      <div style={styles.dots}>
        {STEPS.map((s, i) => (
          <span
            key={s.title}
            style={{ ...styles.dot, background: i <= step ? 'var(--color-primary)' : 'var(--color-border)' }}
          />
        ))}
      </div>

      <div style={styles.body}>
        <h1 style={styles.title}>{current?.title}</h1>
        <p style={styles.sub}>{current?.sub}</p>

        {/* Step 0: Display name */}
        {step === 0 && (
          <div style={styles.fields}>
            <Field label={`${t('firstNameLabel')} *`}>
              <input
                style={styles.input}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                maxLength={80}
              />
            </Field>
            <Field label={t('lastNameLabel')}>
              <input
                style={styles.input}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                maxLength={80}
              />
            </Field>
            <p style={styles.hint}>
              {t('profilePhotoHint')}
            </p>
          </div>
        )}

        {/* Step 1: Language */}
        {step === 1 && (
          <div style={styles.langGrid}>
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                style={{
                  ...styles.langBtn,
                  ...(lang === l.code ? styles.langBtnActive : {}),
                  direction: l.code === 'ar' ? 'rtl' : 'ltr',
                }}
                onClick={() => setLang(l.code)}
              >
                {l.label}
              </button>
            ))}
          </div>
        )}

        {/* Step 2 (conditional): Office selector */}
        {step === officeStepIndex && user && (
          <div style={styles.fields}>
            <Field label={t('officeLabel')}>
              <select
                style={styles.input}
                value={selectedOffice}
                onChange={(e) => setSelectedOffice(e.target.value)}
              >
                {user.officeIds.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </Field>
            <p style={styles.hint}>{t('officeHint')}</p>
          </div>
        )}

        {/* Last step: confirmation */}
        {isLast && step !== officeStepIndex && (
          <ul style={styles.summary}>
            <li>{t('summaryName')}: <strong>{[firstName, lastName].filter(Boolean).join(' ') || '—'}</strong></li>
            <li>{t('summaryLanguage')}: <strong>{LANGUAGES.find((l) => l.code === lang)?.label}</strong></li>
          </ul>
        )}
      </div>

      {error && <div style={styles.error}>{error}</div>}

      <div style={styles.actions}>
        {step > 0 && (
          <button type="button" onClick={() => setStep((s) => s - 1)} style={styles.back} disabled={busy}>
            {t('btnBack')}
          </button>
        )}
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onNext} style={styles.next} disabled={busy || !user}>
          {busy ? t('btnSaving') : isLast ? t('btnFinish') : t('btnNext')}
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>{label}</span>
      {children}
    </label>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: { maxWidth: 480, width: '100%', margin: '0 auto', background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', padding: 40, display: 'flex', flexDirection: 'column', gap: 28 },
  dots: { display: 'flex', gap: 6, justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: '50%', transition: 'background 0.2s' },
  body: { display: 'flex', flexDirection: 'column', gap: 14, minHeight: 160 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: 0, fontSize: 14, color: 'var(--color-muted)' },
  fields: { display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' as const },
  hint: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  langGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 4 },
  langBtn: { padding: '10px 8px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', background: 'transparent', cursor: 'pointer', fontSize: 13, fontWeight: 500, textAlign: 'center' as const },
  langBtnActive: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: '1px solid var(--color-primary)' },
  summary: { margin: 0, paddingLeft: 20, fontSize: 14, display: 'flex', flexDirection: 'column', gap: 6, color: 'var(--color-muted)' },
  actions: { display: 'flex', gap: 12, alignItems: 'center' },
  back: { background: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '10px 16px', fontSize: 14, cursor: 'pointer' },
  next: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '10px 24px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  error: { color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 12px', fontSize: 13 },
};
