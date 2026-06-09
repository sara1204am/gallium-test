'use client';

import './consent.css';
// Shared consent UI primitives, built on the Gallium `.g-*` design system plus
// the scoped `.cx` stylesheet (consent.css). Ported from the prototype's ui.jsx.
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslations } from 'next-intl';
import { langInfo, langOptions, sanitizeConsentHtml } from './lib';

/* ── Icon ── */
export function Icon({ name, style }: { name: string; style?: React.CSSProperties }) {
  return <i className={`pi pi-${name}`} style={style} aria-hidden />;
}

/* ── Sanitized prose ── */
export function Prose({
  html,
  className = '',
  style,
}: {
  html: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={`cx-prose ${className}`}
      style={style}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: content is sanitized via DOMPurify (sanitizeConsentHtml)
      dangerouslySetInnerHTML={{ __html: sanitizeConsentHtml(html) }}
    />
  );
}

/* ── Tags ── */
type TagTone = 'message' | 'notification' | 'warning' | 'error' | 'draft' | 'violet';
export function Tag({ tone = 'draft', icon, children }: { tone?: TagTone; icon?: string; children: ReactNode }) {
  const cls = tone === 'violet' ? 'g-tag cx-tag-violet' : `g-tag g-tag-${tone}`;
  return (
    <span className={cls}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export type StatusAgreement = {
  isActive: boolean;
  expiresAt: string | null;
  translations: { length: number };
};
export function StatusTag({ ag }: { ag: StatusAgreement }) {
  const t = useTranslations('consent');
  const expired = !ag.isActive && !!ag.expiresAt && new Date(ag.expiresAt) < new Date();
  if (ag.isActive) return <Tag tone="notification" icon="circle-fill">{t('status.active')}</Tag>;
  if (expired) return <Tag tone="warning" icon="clock">{t('status.expired')}</Tag>;
  if (ag.translations.length === 0) return <Tag tone="draft" icon="pencil">{t('status.draft')}</Tag>;
  return <Tag tone="draft" icon="circle">{t('status.inactive')}</Tag>;
}

export function AudienceTag({ audience }: { audience: 'staff' | 'subject' }) {
  const t = useTranslations('consent');
  return audience === 'staff' ? (
    <Tag tone="message" icon="users">{t('audience.staff')}</Tag>
  ) : (
    <Tag tone="violet" icon="user">{t('audience.subjects')}</Tag>
  );
}

export function LangPill({ lang, isDefault }: { lang: string; isDefault?: boolean }) {
  const t = useTranslations('consent');
  const L = langInfo(lang);
  return (
    <span className="g-tag g-tag-draft" style={{ gap: 6 }}>
      <span style={{ fontSize: 13 }}>{L.flag}</span>
      {L.label}
      {isDefault && (
        <span style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--g-primary)', marginLeft: 2 }}>
          {t('default').toUpperCase()}
        </span>
      )}
    </span>
  );
}

/* ── Stat tile ── */
export function Stat({
  label,
  value,
  foot,
  footIcon,
  footTone,
}: {
  label: string;
  value: ReactNode;
  foot?: string;
  footIcon?: string;
  footTone?: 'green' | 'amber' | 'primary';
}) {
  const color =
    footTone === 'green'
      ? 'var(--g-success)'
      : footTone === 'amber'
        ? 'var(--g-warn)'
        : footTone === 'primary'
          ? 'var(--g-primary)'
          : undefined;
  return (
    <div className="cx-stat">
      <div className="cx-stat-label">{label}</div>
      <div className="cx-stat-val">{value}</div>
      {foot && (
        <div className="cx-stat-foot" style={{ color }}>
          {footIcon && <Icon name={footIcon} />}
          {foot}
        </div>
      )}
    </div>
  );
}

/* ── Info box ── */
export function InfoBox({
  tone = 'blue',
  icon = 'info-circle',
  children,
}: {
  tone?: 'blue' | 'amber' | 'green';
  icon?: string;
  children: ReactNode;
}) {
  return (
    <div className={`cx-infobox ${tone}`}>
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

/* ── Empty state ── */
export function EmptyState({
  icon,
  title,
  sub,
  action,
}: {
  icon: string;
  title: string;
  sub?: string;
  action?: ReactNode;
}) {
  return (
    <div className="g-empty">
      <div className="g-empty-ico">
        <Icon name={icon} />
      </div>
      <div className="g-empty-title">{title}</div>
      {sub && <div className="g-empty-sub">{sub}</div>}
      {action}
    </div>
  );
}

/* ── Table skeleton ── */
export function TableSkeleton({ cols = 6, rows = 4 }: { cols?: number; rows?: number }) {
  return (
    <table className="g-table">
      <tbody>
        {Array.from({ length: rows }).map((_, r) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholder
          <tr key={r}>
            {Array.from({ length: cols }).map((_, c) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholder
              <td key={c}>
                <div
                  className="cx-skel"
                  style={{ height: 14, width: c === 0 ? '70%' : c === cols - 1 ? 40 : '55%' }}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ── Steps ── */
export function Steps({ current, steps }: { current: number; steps: string[] }) {
  const t = useTranslations('consent');
  return (
    <div className="cx-steps">
      {steps.map((s, i) => (
        <div key={s} style={{ display: 'contents' }}>
          <div className={`cx-step ${i === current ? 'active' : ''} ${i < current ? 'done' : ''}`}>
            <div className="cx-step-num">{i < current ? <Icon name="check" /> : i + 1}</div>
            <div className="cx-step-label">
              <span className="cx-step-kicker">{t('wizard.step', { n: i + 1 })}</span>
              <span className="cx-step-name">{s}</span>
            </div>
          </div>
          {i < steps.length - 1 && <div className={`cx-step-bar ${i < current ? 'done' : ''}`} />}
        </div>
      ))}
    </div>
  );
}

/* ── Version chain ── */
export function VersionChain({ chain, current }: { chain: string[]; current: string }) {
  const t = useTranslations('consent');
  return (
    <div className="cx-vchain">
      {chain.map((v, i) => {
        const isCurrent = v === current;
        return (
          <div className="cx-vnode" key={v}>
            <div className={`cx-vbox ${isCurrent ? 'current' : ''}`}>
              <span className="cx-vver">{v}</span>
              <span className="cx-vmeta">
                {isCurrent ? t('chain.current') : t('chain.superseded')}
              </span>
            </div>
            {i < chain.length - 1 && (
              <span className="cx-varrow">
                <Icon name="arrow-right" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── AI thinking ── */
export function AiThinking({ label }: { label: string }) {
  const t = useTranslations('consent');
  return (
    <div className="cx-ai-thinking">
      <div className="cx-ai-wave">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="cx-col" style={{ alignItems: 'center', gap: 4 }}>
        <strong style={{ fontSize: 14 }}>{label}</strong>
        <span className="cx-muted" style={{ fontSize: 12 }}>
          {t('ai.poweredBy')}
        </span>
      </div>
    </div>
  );
}

/* ── Switch ── */
export function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`g-switch ${on ? 'on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <i aria-hidden />
    </button>
  );
}

/* ── Segmented ── */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="g-segment">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          className={value === o.value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── Dropdown (custom, flag-aware) ── */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  placeholder,
  invalid,
  withFlags,
}: {
  value: T;
  options: Array<{ value: T; label: string; flag?: string }>;
  onChange: (v: T) => void;
  placeholder?: string;
  invalid?: boolean;
  withFlags?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const sel = options.find((o) => o.value === value);
  return (
    <div className="g-select-wrap cx-dd" ref={ref} style={{ position: 'relative', display: 'block' }}>
      <button
        type="button"
        className={`g-input ${invalid ? 'invalid' : ''}`}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'pointer', textAlign: 'left' }}
        onClick={() => setOpen((o) => !o)}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: sel ? 'var(--g-text)' : 'var(--g-subtle)' }}>
          {withFlags && sel?.flag && <span style={{ fontSize: 15 }}>{sel.flag}</span>}
          {sel ? sel.label : (placeholder ?? '')}
        </span>
        <Icon name="chevron-down" style={{ fontSize: 12, color: 'var(--g-muted)' }} />
      </button>
      {open && (
        <div className="cx-dd-panel" style={panelStyle}>
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              className="cx-dd-opt"
              style={optStyle(o.value === value)}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {withFlags && o.flag && <span style={{ fontSize: 15 }}>{o.flag}</span>}
              {o.label}
              {o.value === value && <Icon name="check" style={{ marginLeft: 'auto', color: 'var(--g-primary)', fontSize: 12 }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  top: 'calc(100% + 5px)',
  left: 0,
  right: 0,
  zIndex: 60,
  background: 'var(--g-surface)',
  border: '1px solid var(--g-border)',
  borderRadius: 'var(--g-radius)',
  boxShadow: 'var(--g-shadow-pop)',
  padding: 6,
  maxHeight: 280,
  overflowY: 'auto',
};
function optStyle(selected: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    padding: '8px 11px',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13.5,
    width: '100%',
    border: 'none',
    textAlign: 'left',
    background: selected ? 'var(--g-primary-soft)' : 'transparent',
    color: selected ? 'var(--g-primary)' : 'var(--g-text-2)',
    fontWeight: selected ? 600 : 400,
  };
}

/* ── Field wrapper ── */
export function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      {label && (
        <label className="g-label" htmlFor={id}>
          {label}
          {required && <span style={{ color: 'var(--g-danger)', marginLeft: 2 }}>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <div className="g-error-text">
          <Icon name="exclamation-circle" />
          {error}
        </div>
      ) : hint ? (
        <div className="g-help">{hint}</div>
      ) : null}
    </div>
  );
}

/* ── Menu (kebab popover) ── */
export type MenuItem =
  | { sep: true }
  | { sep?: false; icon?: string; label: string; danger?: boolean; onClick: () => void };
export function Menu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button type="button" className="g-btn g-btn-icon g-btn-text" onClick={() => setOpen((o) => !o)}>
        <Icon name="ellipsis-v" />
      </button>
      {open && (
        <div className="g-menu" style={menuStyle}>
          {items.map((it, i) =>
            'sep' in it && it.sep ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: separators are positional
              <div key={i} className="g-menu-sep" />
            ) : (
              <button
                type="button"
                key={(it as { label: string }).label}
                className={`g-menu-item ${(it as { danger?: boolean }).danger ? 'danger' : ''}`}
                onClick={() => {
                  setOpen(false);
                  (it as { onClick: () => void }).onClick();
                }}
              >
                {(it as { icon?: string }).icon && <Icon name={(it as { icon: string }).icon} />}
                {(it as { label: string }).label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
const menuStyle: React.CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 'calc(100% + 4px)',
  zIndex: 70,
  background: 'var(--g-surface)',
  border: '1px solid var(--g-border)',
  borderRadius: 'var(--g-radius)',
  boxShadow: 'var(--g-shadow-pop)',
  padding: 5,
  minWidth: 188,
};

/* ── Dialog ── */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size,
  footBetween,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'lg';
  footBetween?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="g-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`g-modal cx ${size === 'lg' ? 'g-modal-lg' : ''}`} role="dialog" aria-modal="true">
        {title && (
          <div className="g-modal-head">
            <div>
              <div className="mh-title">{title}</div>
              {subtitle && <div className="mh-sub">{subtitle}</div>}
            </div>
            <button type="button" className="g-btn g-btn-icon g-btn-text mh-close" onClick={onClose}>
              <Icon name="times" />
            </button>
          </div>
        )}
        <div className="g-modal-body">{children}</div>
        {footer && (
          <div className="g-modal-foot" style={footBetween ? { justifyContent: 'space-between' } : undefined}>
            {footBetween ? footer : <><span className="spacer" />{footer}</>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Toasts ── */
export type ToastType = 'success' | 'error' | 'info' | 'warn';
export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  msg?: string;
}
let toastSeq = 0;
export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: string) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (type: ToastType, title: string, msg?: string) => {
      toastSeq += 1;
      const id = `t${toastSeq}`;
      setToasts((ts) => [...ts, { id, type, title, msg }]);
      setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );
  return { toasts, toast, dismiss };
}

export function Toaster({ toasts, dismiss }: { toasts: ToastItem[]; dismiss: (id: string) => void }) {
  const ico: Record<ToastType, string> = {
    success: 'check-circle',
    error: 'times-circle',
    warn: 'exclamation-triangle',
    info: 'info-circle',
  };
  return (
    <div className="g-toasts cx">
      {toasts.map((t) => (
        <div key={t.id} className={`g-toast ${t.type}`}>
          <Icon name={ico[t.type]} style={{ fontSize: 16 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="g-toast-title">{t.title}</div>
            {t.msg && <div className="g-toast-msg">{t.msg}</div>}
          </div>
          <button type="button" className="g-toast-close" onClick={() => dismiss(t.id)}>
            <Icon name="times" />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ── Confirm dialog ── */
export interface ConfirmOpts {
  tone?: 'danger' | 'warn' | 'primary';
  icon?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmIcon?: string;
  onConfirm: () => void;
}
export function useConfirm() {
  const [state, setState] = useState<ConfirmOpts | null>(null);
  const confirm = useCallback((opts: ConfirmOpts) => setState(opts), []);
  const close = useCallback(() => setState(null), []);
  return { state, confirm, close };
}

export function ConfirmDialog({ state, close }: { state: ConfirmOpts | null; close: () => void }) {
  const t = useTranslations('consent');
  if (!state) return null;
  const tone = state.tone ?? 'warn';
  return (
    <Dialog
      open
      onClose={close}
      footer={
        <>
          <button type="button" className="g-btn g-btn-text" onClick={close}>
            {t('actions.cancel')}
          </button>
          <button
            type="button"
            className={`g-btn ${tone === 'danger' ? 'g-btn-danger' : 'g-btn-primary'}`}
            onClick={() => {
              close();
              state.onConfirm();
            }}
          >
            {state.confirmIcon && <Icon name={state.confirmIcon} />}
            {state.confirmLabel ?? t('actions.confirm')}
          </button>
        </>
      }
    >
      <div className="cx-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div className={`g-confirm-icon ${tone}`}>
          <Icon name={state.icon ?? 'exclamation-triangle'} />
        </div>
        <div>
          <div className="mh-title" style={{ marginBottom: 6, fontSize: 16, fontWeight: 700 }}>
            {state.title}
          </div>
          <div className="cx-muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            {state.message}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export { langOptions };
