'use client';

/** Inline panel banner (error / limit). Caller passes already-translated copy. */
export function Banner({
  kind,
  title,
  text,
  actionLabel,
  onAction,
}: {
  kind: 'warn' | 'error';
  title?: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className={`ai-banner ${kind === 'warn' ? 'is-warn' : 'is-error'}`} role="alert">
      <i
        className={`pi ${kind === 'warn' ? 'pi-exclamation-triangle' : 'pi-times-circle'} lead`}
        aria-hidden="true"
      />
      <div className="ai-banner-text">
        {title && <b>{title}</b>}
        {text}
      </div>
      {actionLabel && (
        <button type="button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
