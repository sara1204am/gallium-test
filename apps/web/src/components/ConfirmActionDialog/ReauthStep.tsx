'use client';

// Online step-up UI. Passkey-first: when the user has a passkey it is shown as
// the PRIMARY/recommended method (the footer "Verify" CTA triggers the native
// passkey flow). Password is a secondary fallback, revealed via "Use password
// instead" (or after a passkey failure/cancel). When the user has no passkey,
// the password form is shown directly. The actual verify is driven by the
// dialog footer through the imperative `verify()` ref.
import { useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { useTranslations } from 'next-intl';
import { Password } from 'primereact/password';
import { useReauth, type ReauthMethods } from '@/hooks/useReauth';

export interface ReauthStepRef {
  verify: () => Promise<boolean>;
}

export interface ReauthStepProps {
  /** Disable inputs while the parent is submitting. */
  disabled: boolean;
  /** Called once when a verification succeeds. */
  onVerified: () => void;
  /** Bracket a verify round so the machine can show an 'authenticating' state. */
  onAuthStart?: () => void;
  onAuthEnd?: () => void;
  /** Called when the step becomes ready to submit (passkey primary, or password typed). */
  onReadyChange?: (ready: boolean) => void;
  /** Called when the user presses Enter in the password field. */
  onEnter?: () => void;
}

export const ReauthStep = forwardRef<ReauthStepRef, ReauthStepProps>(
  ({ disabled, onVerified, onAuthStart, onAuthEnd, onReadyChange, onEnter }, ref) => {
    const t = useTranslations('confirmModal');
    const reauth = useReauth();
    const [methods, setMethods] = useState<ReauthMethods | null>(null);
    const [password, setPassword] = useState('');
    const [usePassword, setUsePassword] = useState(false); // user fell back to password
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [verified, setVerified] = useState(false);

    useEffect(() => {
      let alive = true;
      reauth
        .getMethods()
        .then((m) => {
          if (alive) setMethods(m);
        })
        .catch(() => {
          if (alive) setMethods({ password: false, passkey: false, totp: false });
        });
      return () => {
        alive = false;
      };
    }, [reauth]);

    // Passkey is the primary method unless the user explicitly switched to password.
    const passkeyMode = Boolean(methods?.passkey) && !usePassword;
    const showPasswordField = Boolean(methods?.password) && (usePassword || !methods?.passkey);

    useImperativeHandle(ref, () => ({
      verify: async () => {
        if (verified) return true; // already verified — proceed
        if (busy) return false; // a verify is in flight — do NOT signal success
        setBusy(true);
        setError(false);
        onAuthStart?.();
        try {
          if (passkeyMode) {
            await reauth.verifyPasskey();
          } else {
            await reauth.verifyPassword(password);
          }
          setVerified(true);
          onVerified();
          return true;
        } catch {
          setError(true);
          return false;
        } finally {
          onAuthEnd?.();
          setBusy(false);
        }
      },
    }));

    // In passkey mode the CTA is always actionable; in password mode it needs a value.
    useEffect(() => {
      const ready = methods ? (passkeyMode ? true : password.length > 0) : false;
      onReadyChange?.(ready);
    }, [password, methods, passkeyMode, onReadyChange]);

    if (!methods) {
      return (
        <p className="g-cad-status is-muted" role="status" aria-live="polite">
          <i className="pi pi-spin pi-spinner" aria-hidden="true" />
          {t('reauth.loading')}
        </p>
      );
    }

    // Dedicated success state shown before the action runs / auto-closes.
    if (verified) {
      return (
        <p className="g-cad-status is-success" role="status">
          <i className="pi pi-check-circle" aria-hidden="true" />
          {t('reauth.verified')}
        </p>
      );
    }

    return (
      <>
        {passkeyMode ? (
          <div className="g-cad-field">
            <span className="g-cad-reco-row">
              <span className="g-cad-reco">{t('reauth.recommended')}</span>
              <span className="g-cad-passkey-name">
                <i className="pi pi-key" aria-hidden="true" />
                {t('reauth.passkey.label')}
              </span>
            </span>
            <p className="g-cad-hint">{t('reauth.passkeyRecommended')}</p>
            {error ? (
              <p className="g-cad-status is-danger" role="alert">
                <i className="pi pi-times-circle" aria-hidden="true" />
                {t('reauth.passkeyError')}
              </p>
            ) : null}
            {methods.password ? (
              <button
                type="button"
                className="g-cad-link"
                onClick={() => {
                  setUsePassword(true);
                  setError(false);
                }}
                data-testid="reauth-use-password"
              >
                {t('reauth.usePassword')}
              </button>
            ) : null}
          </div>
        ) : null}

        {showPasswordField ? (
          <div className="g-cad-field">
            <label htmlFor="confirm-reauth-password" className="g-cad-field-label">
              {t('reauth.password.label')}
            </label>
            <div className="g-cad-input-row">
              <Password
                inputId="confirm-reauth-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                feedback={false}
                toggleMask
                disabled={disabled || busy}
                className="flex-1"
                inputClassName="w-full"
                placeholder={t('reauth.password.placeholder')}
                // `new-password` stops the browser password-manager from treating
                // this as a login and spilling the saved email into a nearby text
                // field (e.g. the global search box).
                autoComplete="new-password"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onEnter?.();
                }}
              />
            </div>
            {error ? (
              <p className="g-cad-status is-danger" role="alert">
                <i className="pi pi-times-circle" aria-hidden="true" />
                {t('reauth.error')}
              </p>
            ) : null}
            {methods.passkey ? (
              <button
                type="button"
                className="g-cad-link"
                onClick={() => {
                  setUsePassword(false);
                  setError(false);
                  setPassword('');
                }}
                data-testid="reauth-use-passkey"
              >
                {t('reauth.usePasskey')}
              </button>
            ) : null}
          </div>
        ) : null}

        {!methods.password && !methods.passkey ? (
          <p className="g-cad-status is-danger" role="alert">
            {t('reauth.noMethods')}
          </p>
        ) : null}
      </>
    );
  },
);

ReauthStep.displayName = 'ReauthStep';
