'use client';

// QuickLinkToggle — renders a toggle checkbox that enables / disables the
// public sharing link for a library item.
//
// Props:
//   itemId       — library item UUID
//   initialSlug  — value of library.quickLink (null = link not yet enabled)
//   status       — item's publish status; only 'published' items may be shared
//
// Behaviour:
//   • Toggle ON  → POST /api/library/[id]/quick-link
//                  Shows the URL in a read-only input with a "Copy" button.
//   • Toggle OFF → DELETE /api/library/[id]/quick-link  (with confirmation)
//                  Hides the URL immediately.
//   • While the request is in-flight the toggle is disabled.
//   • API errors surface as an inline message (no page-level toast required).
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { enableQuickLink, disableQuickLink, type QuickLinkResult } from '@/lib/api/library';

interface Props {
  itemId: string;
  initialSlug: string | null;
  status: string;
}

export function QuickLinkToggle({ itemId, initialSlug, status }: Props) {
  const [slug, setSlug] = useState<string | null>(initialSlug);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const t = useTranslations('quickLink');

  const isPublished = status === 'published';
  const isEnabled = slug !== null;

  const publicUrl = slug
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/library/ql/${slug}`
    : null;

  function handleCopy() {
    if (!publicUrl) return;
    navigator.clipboard.writeText(publicUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function handleToggle() {
    if (!isPublished) return;
    setError(null);

    if (isEnabled) {
      // Ask for confirmation before revoking — the link goes dead immediately.
      if (!confirm(t('revokeConfirm'))) return;

      startTransition(async () => {
        try {
          await disableQuickLink(itemId);
          setSlug(null);
        } catch {
          setError(t('revokeFailed'));
        }
      });
    } else {
      startTransition(async () => {
        try {
          const result: QuickLinkResult = await enableQuickLink(itemId);
          setSlug(result.quickLink);
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === 'item_not_published') {
            setError(t('publishFirstError'));
          } else {
            setError(t('generateFailed'));
          }
        }
      });
    }
  }

  return (
    <div style={styles.root}>
      <label style={styles.label}>
        <input
          type="checkbox"
          checked={isEnabled}
          disabled={isPending || !isPublished}
          onChange={handleToggle}
          style={styles.checkbox}
          aria-label={t('toggleLabel')}
        />
        <span style={styles.labelText}>
          {isEnabled ? t('enabled') : t('enable')}
        </span>
        {!isPublished && (
          <span style={styles.hint}>{t('publishHint')}</span>
        )}
      </label>

      {isPending && (
        <p style={styles.pending}>
          {isEnabled ? t('revoking') : t('generating')}
        </p>
      )}

      {error && <p style={styles.error}>{error}</p>}

      {isEnabled && publicUrl && !isPending && (
        <div style={styles.urlRow}>
          <input
            type="text"
            readOnly
            value={publicUrl}
            style={styles.urlInput}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t('urlLabel')}
          />
          <button
            type="button"
            onClick={handleCopy}
            style={styles.copyBtn}
            aria-label={t('copyLabel')}
          >
            {copied ? t('copied') : t('copy')}
          </button>
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={styles.previewLink}
            aria-label={t('previewLabel')}
          >
            {t('preview')}
          </a>
        </div>
      )}

      {isEnabled && (
        <p style={styles.notice}>{t('notice')}</p>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root:        { marginTop: 16 },
  label:       { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' },
  checkbox:    { width: 16, height: 16, cursor: 'pointer', accentColor: 'var(--lib-accent)' },
  labelText:   { fontSize: 14, fontWeight: 500, color: 'var(--lib-fg)' },
  hint:        { fontSize: 13, color: 'var(--lib-fg-subtle)' },
  pending:     { fontSize: 13, color: 'var(--lib-fg-muted)', marginTop: 8 },
  error:       { fontSize: 13, color: '#dc2626', marginTop: 8 },
  urlRow:      { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 },
  urlInput:    { flex: 1, fontSize: 13, padding: '6px 10px', border: '1px solid var(--lib-border)', borderRadius: 'var(--lib-radius-sm)', background: 'var(--lib-surface-2)', color: 'var(--lib-fg)', outline: 'none', minWidth: 0 },
  copyBtn:     { flexShrink: 0, fontSize: 13, fontWeight: 500, padding: '6px 14px', background: 'var(--lib-accent)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--lib-radius-sm)', cursor: 'pointer', whiteSpace: 'nowrap' },
  previewLink: { flexShrink: 0, fontSize: 13, color: 'var(--lib-accent)', textDecoration: 'none', whiteSpace: 'nowrap' },
  notice:      { fontSize: 12, color: 'var(--lib-fg-muted)', marginTop: 8, lineHeight: 1.5 },
};
