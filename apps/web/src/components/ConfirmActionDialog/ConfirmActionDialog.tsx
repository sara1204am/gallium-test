'use client';

// Shared, domain-agnostic confirmation modal for critical/destructive actions.
// Owns the full lifecycle: gating (reauth / type-name), anti double-submit,
// submitting lock, error+retry, and accessibility — consumers inject only the
// action and texts. See AGENTS.md for the contract and open modes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { useConnectivity } from '@/hooks/useConnectivity';
import { ReauthStep } from './ReauthStep';
import { OfflineNameConfirm } from './OfflineNameConfirm';
import { useConfirmActionMachine } from './useConfirmActionMachine';
import type { ReauthStepRef } from './ReauthStep';
import type {
  ConfirmActionDialogProps,
  ConfirmSeverity,
  ConfirmSlotCtx,
  ConfirmText,
} from './types';

const SEVERITY_ICON: Record<ConfirmSeverity, string> = {
  danger: 'pi pi-exclamation-triangle',
  warning: 'pi pi-exclamation-triangle',
  info: 'pi pi-info-circle',
};

const SIZE_WIDTH: Record<NonNullable<ConfirmActionDialogProps['size']>, string> = {
  sm: '28rem',
  md: '32rem',
  lg: '40rem',
};

function makeErrorRef(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 8).toUpperCase();
    }
  } catch {
    /* fall through */
  }
  return Math.abs(Date.now() % 100000000).toString(36).toUpperCase();
}

/** A bare string that looks like `a.b.c` (dotted, no spaces) is treated as an
 *  i18n key when it resolves; anything else is shown literally. */
const KEY_SHAPE = /^[\w-]+(?:\.[\w-]+)+$/;

/** Resolve a ConfirmText (raw string, i18n key, or {key,values}) to a string. */
function useResolveText() {
  const t = useTranslations();
  return useCallback(
    (tx?: ConfirmText, fallbackKey?: string): string => {
      // Default: fallbackKey is relative to the `confirmModal` namespace, but
      // `t` is the ROOT translator (so consumer keys from any namespace resolve)
      // — prefix it before lookup.
      if (tx == null) {
        if (!fallbackKey) return '';
        const full = `confirmModal.${fallbackKey}`;
        try {
          return t.has(full) ? t(full) : '';
        } catch {
          return '';
        }
      }
      if (typeof tx === 'string') {
        // Translate a key-shaped string when it exists; otherwise show literally.
        try {
          if (KEY_SHAPE.test(tx) && t.has(tx)) return t(tx);
        } catch {
          /* fall through to literal */
        }
        return tx;
      }
      try {
        return t.has(tx.key) ? t(tx.key, tx.values) : tx.key;
      } catch {
        return tx.key;
      }
    },
    [t],
  );
}

export function ConfirmActionDialog(props: ConfirmActionDialogProps) {
  const {
    action,
    onConfirm,
    onCancel,
    onError,
    visible: controlledVisible,
    onClose,
    trigger,
    title,
    description,
    consequences,
    confirmLabel,
    cancelLabel,
    content,
    footerExtra,
    canConfirm,
    confirmation = 'none',
    entityName,
    confirmationText,
    requireReauth,
    severity = 'danger',
    size = 'md',
    confirmButtonProps,
    confirmCooldownMs,
  } = props;

  const t = useTranslations('confirmModal');
  const resolve = useResolveText();
  const { isOnline } = useConnectivity();
  const [machine, dispatch] = useConfirmActionMachine();

  // ── open mode ──
  const [internalVisible, setInternalVisible] = useState(false);
  const isDeclarative = typeof trigger === 'function';
  const visible = isDeclarative ? internalVisible : Boolean(controlledVisible);

  if (process.env.NODE_ENV !== 'production' && isDeclarative && (controlledVisible !== undefined || onClose)) {
    // biome-ignore lint/suspicious/noConsole: dev-only API-misuse warning, guarded by NODE_ENV.
    console.warn('[ConfirmActionDialog] Pass `trigger` OR `visible/onClose`, not both.');
  }
  if (
    process.env.NODE_ENV !== 'production' &&
    requireReauth &&
    (confirmation === 'auto' || confirmation === 'reauth')
  ) {
    // biome-ignore lint/suspicious/noConsole: dev-only API-misuse warning, guarded by NODE_ENV.
    console.warn(`[ConfirmActionDialog] \`requireReauth\` is a no-op with confirmation='${confirmation}' (online already reauths).`);
  }

  // ── gates ──
  const [reauthVerified, setReauthVerified] = useState(false);
  const [reauthReady, setReauthReady] = useState(false);
  const reauthRef = useRef<ReauthStepRef>(null);
  const [nameMatched, setNameMatched] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  // Resolve which gates apply for the current connectivity (see strategy matrix).
  const { needsReauth, needsTypeName } = useMemo(() => {
    if (isOnline) {
      return {
        needsReauth:
          confirmation === 'reauth' ||
          confirmation === 'auto' ||
          ((confirmation === 'none' || confirmation === 'type-name') && Boolean(requireReauth)),
        needsTypeName: confirmation === 'type-name',
      };
    }
    // Offline: reauth is impossible → any strategy that wanted it degrades to type-name.
    return {
      needsReauth: false,
      needsTypeName:
        confirmation === 'type-name' ||
        confirmation === 'reauth' ||
        confirmation === 'auto' ||
        ((confirmation === 'none') && Boolean(requireReauth)),
    };
  }, [isOnline, confirmation, requireReauth]);

  const expectedName = confirmationText ?? entityName ?? '';
  const noTarget = needsTypeName && expectedName.length === 0;

  const submitting = machine.status === 'submitting';

  // ── anti double-submit ──
  const runIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const actionRef = useRef(action);
  actionRef.current = action;

  // Reset everything on open; tear down on close.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally keyed on the open/close transition only; the setters and `dispatch` are stable and `confirmCooldownMs` is read fresh each open.
  useEffect(() => {
    if (visible) {
      runIdRef.current += 1;
      inFlightRef.current = false;
      setReauthVerified(false);
      setNameMatched(false);
      setCooldownLeft(confirmCooldownMs && confirmCooldownMs > 0 ? confirmCooldownMs : 0);
      dispatch({ type: 'OPEN' });
    } else {
      dispatch({ type: 'RESET' });
    }
  }, [visible]);

  // Cooldown ticker.
  useEffect(() => {
    if (!visible || cooldownLeft <= 0) return;
    const id = setInterval(() => {
      setCooldownLeft((ms) => Math.max(0, ms - 250));
    }, 250);
    return () => clearInterval(id);
  }, [visible, cooldownLeft]);

  // ── confirm-enabled computation (canConfirm is an INPUT, see slot ordering) ──
  const slotCtxBase: Omit<ConfirmSlotCtx, 'confirmEnabled'> = { state: machine.status, submitting };
  const canConfirmPass = canConfirm ? canConfirm(slotCtxBase) : true;
  const gatePass =
    !noTarget && (!needsReauth || reauthVerified || reauthReady) && (!needsTypeName || nameMatched);
  const confirmEnabled =
    canConfirmPass && gatePass && cooldownLeft <= 0 && !submitting && machine.status !== 'success';
  const slotCtx: ConfirmSlotCtx = { ...slotCtxBase, confirmEnabled };

  // ── close handling ──
  const hide = useCallback(() => {
    if (isDeclarative) setInternalVisible(false);
    else onClose?.();
  }, [isDeclarative, onClose]);

  const requestCancel = useCallback(() => {
    if (machine.status === 'submitting') return; // locked
    runIdRef.current += 1; // invalidate any in-flight promise
    onCancel?.();
    hide();
  }, [machine.status, onCancel, hide]);

  const handleConfirm = useCallback(async () => {
    if (!confirmEnabled || inFlightRef.current) return;
    // Guard the WHOLE flow (step-up verify + action). Without this, a rapid
    // second click / Enter while the first verify is still in flight could slip
    // a concurrent attempt past the reauth gate and run the action.
    inFlightRef.current = true;
    try {
      if (needsReauth && !reauthVerified) {
        const ok = await reauthRef.current?.verify();
        if (!ok) return; // verification failed — stay open, ReauthStep shows the error
      }

      const myRun = runIdRef.current;
      dispatch({ type: 'RUN' });
      try {
        await actionRef.current();
        if (myRun !== runIdRef.current) return; // stale — discard (ADD-01/03)
        dispatch({ type: 'SUCCESS' });
        onConfirm?.();
        hide();
      } catch (e) {
        if (myRun !== runIdRef.current) return;
        dispatch({ type: 'ERROR', ref: makeErrorRef(), code: 'action_failed' });
        onError?.(e);
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [confirmEnabled, needsReauth, reauthVerified, onConfirm, onError, hide, dispatch]);

  const open = useCallback(() => setInternalVisible(true), []);

  // ── render ──
  const sevClass = `is-${severity}`; // is-danger | is-warning | is-info
  const consequencesList = consequences == null ? [] : Array.isArray(consequences) ? consequences : [consequences];
  const isError = machine.status === 'error';
  const descText = resolve(description, 'description.default');

  // CTA reflects the step: while a reauth gate is still pending the action is a
  // two-step "verify & continue"; once verified (or no reauth) it's the plain
  // confirm. A consumer-supplied `confirmLabel` always wins.
  const defaultConfirmKey = 'button.confirm';
  const confirmText = isError
    ? t('button.retry')
    : cooldownLeft > 0
      ? t('cooldown.waiting', { seconds: Math.ceil(cooldownLeft / 1000) })
      : resolve(confirmLabel, defaultConfirmKey);

  const header = (
    <span className="g-cad-head" id="confirm-action-title">
      <span className={`g-cad-ico ${sevClass}`} aria-hidden="true">
        <i className={SEVERITY_ICON[severity]} />
      </span>
      <span className="g-cad-title">{resolve(title, 'title.default')}</span>
    </span>
  );

  const footer = (
    <div className="g-cad-foot">
      {footerExtra ? (
        <div className="g-cad-foot-extra">
          {typeof footerExtra === 'function' ? footerExtra(slotCtx) : footerExtra}
        </div>
      ) : null}
      <Button
        label={resolve(cancelLabel, 'button.cancel')}
        severity="secondary"
        outlined
        onClick={requestCancel}
        disabled={submitting}
        data-testid="confirm-action-cancel"
      />
      <Button
        {...confirmButtonProps}
        label={confirmText}
        severity={severity === 'info' ? 'info' : severity === 'warning' ? 'warning' : 'danger'}
        icon={confirmButtonProps?.icon}
        onClick={() => void handleConfirm()}
        loading={submitting}
        disabled={!confirmEnabled && !isError}
        data-testid="confirm-action-confirm"
      />
    </div>
  );

  const dialog = (
    <AppDialog
      visible={visible}
      onHide={requestCancel}
      header={header}
      footer={footer}
      // Modal mask blocks all interaction behind the dialog; portal to <body>
      // and a high base z-index so the dashboard chrome (sticky topbar/search,
      // sidebar) can never sit above the mask or stay clickable.
      modal
      blockScroll
      baseZIndex={11000}
      appendTo={typeof document === 'undefined' ? undefined : document.body}
      closable={!submitting}
      closeOnEscape={!submitting}
      dismissableMask={!submitting}
      focusOnShow
      id="confirm-action-dialog"
      style={{ width: SIZE_WIDTH[size], maxWidth: '95vw' }}
      pt={{
        root: { className: 'g-cad' },
        header: { id: 'confirm-action-title-wrap' },
      }}
    >
      <div className="g-cad-body" aria-describedby="confirm-action-desc">
        {descText ? (
          <p id="confirm-action-desc" className="g-cad-desc">
            {descText}
          </p>
        ) : null}

        {consequencesList.length > 0 ? (
          <div role="alert" className={`g-cad-callout ${sevClass}`}>
            <span className="g-cad-callout-head">
              <i className={SEVERITY_ICON[severity]} aria-hidden="true" />
              {t('consequences.title')}
            </span>
            {consequencesList.length === 1 ? (
              <span className="g-cad-callout-text">{resolve(consequencesList[0])}</span>
            ) : (
              <ul className="g-cad-callout-list">
                {consequencesList.map((c) => {
                  const key = typeof c === 'string' ? c : c.key;
                  return <li key={key}>{resolve(c)}</li>;
                })}
              </ul>
            )}
          </div>
        ) : null}

        {typeof content === 'function' ? content(slotCtx) : content}

        {noTarget ? (
          <p className="g-cad-status is-danger" role="alert">
            {t('offline.noTarget')}
          </p>
        ) : needsReauth ? (
          <div className="g-cad-section">
            <div className="g-cad-section-head">
              <span className="g-cad-section-ico" aria-hidden="true">
                <i className="pi pi-shield" />
              </span>
              <span className="g-cad-section-label">{t('reauth.sectionTitle')}</span>
            </div>
            <p className="g-cad-hint">{t('reauth.hint')}</p>
            <ReauthStep
              ref={reauthRef}
              disabled={submitting}
              onVerified={() => setReauthVerified(true)}
              onReadyChange={setReauthReady}
              onAuthStart={() => dispatch({ type: 'AUTH_START' })}
              onAuthEnd={() => dispatch({ type: 'AUTH_DONE' })}
              onEnter={() => void handleConfirm()}
            />
          </div>
        ) : needsTypeName ? (
          <div className="g-cad-section">
            {!isOnline ? (
              <p className="g-cad-status is-warn" role="status">
                <i className="pi pi-wifi-off" aria-hidden="true" />
                {t('offline.banner')}
              </p>
            ) : null}
            <OfflineNameConfirm
              expected={expectedName}
              disabled={submitting}
              onMatchChange={setNameMatched}
            />
          </div>
        ) : null}

        {submitting ? (
          <p className="g-cad-status is-muted" role="status" aria-live="polite">
            <i className="pi pi-spin pi-spinner" aria-hidden="true" />
            {t('submitting.hint')}
          </p>
        ) : null}

        {isError ? (
          <p className="g-cad-status is-danger" role="alert">
            <i className="pi pi-times-circle" aria-hidden="true" />
            {t('error.reference', { ref: machine.errorRef ?? '' })}
          </p>
        ) : null}
      </div>
    </AppDialog>
  );

  return (
    <>
      {isDeclarative && trigger ? trigger(open) : null}
      {dialog}
    </>
  );
}
