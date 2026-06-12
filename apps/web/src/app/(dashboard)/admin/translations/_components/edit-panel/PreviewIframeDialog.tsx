'use client';

/**
 * PreviewIframeDialog (FR-UX-04). In-context preview of the running app in the
 * selected language. Sandboxed iframe (allow-scripts + allow-same-origin) so
 * arbitrary apps can self-render but can't redirect the editor window.
 *
 * The trigger button is rendered separately by the consumer (LangTabContent),
 * which decides whether to disable based on `appPreviewUrl`.
 */
import { useEffect, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Icon } from '../ui';

export interface PreviewIframeDialogProps {
  open: boolean;
  onClose: () => void;
  appPreviewUrl: string;
  previewQueryParam: string;
  lang: { code: string; name: string; flag: string | null };
}

function buildPreviewUrl(base: string, param: string, code: string): string {
  // param can be e.g. "?locale=" or "&locale=" — preserve as authored.
  const sep = base.includes('?') ? '&' : '';
  // If param already starts with a sep token, use it verbatim; otherwise
  // prepend the right separator.
  const normalised = param.startsWith('?') || param.startsWith('&') ? param : `?${param}`;
  if (base.includes('?') && normalised.startsWith('?')) {
    return `${base}&${normalised.slice(1)}${encodeURIComponent(code)}`;
  }
  const tail =
    sep && normalised.startsWith('?') ? `&${normalised.slice(1)}` : normalised;
  return `${base}${tail}${encodeURIComponent(code)}`;
}

export function PreviewIframeDialog({
  open,
  onClose,
  appPreviewUrl,
  previewQueryParam,
  lang,
}: PreviewIframeDialogProps) {
  const [errored, setErrored] = useState(false);

  // Reset error state whenever the dialog re-opens or the active lang changes —
  // the iframe `src` changes downstream, so it re-fetches.
  // biome-ignore lint/correctness/useExhaustiveDependencies: lang.code is read so we must reset
  useEffect(() => {
    if (open) setErrored(false);
  }, [open, lang.code]);

  const src = buildPreviewUrl(appPreviewUrl, previewQueryParam, lang.code);

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      modal
      dismissableMask
      header={`Preview · ${lang.name}`}
      className="tm-root"
      style={{ width: '80vw', height: '80vh' }}
      contentStyle={{ padding: 0, display: 'flex', flexDirection: 'column', flex: 1 }}
    >
      <div
        style={{
          padding: '8px 14px',
          background: 'var(--tm-info-light)',
          borderBottom: '1px solid var(--tm-border)',
          fontSize: 12,
          color: 'var(--tm-text-2)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Icon name="info" size={12} color="var(--tm-info, #3b82f6)" />
        This is a live preview of the app in {lang.name}. Translations shown are the current saved
        draft.
      </div>
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        {!errored && (
          <iframe
            title={`App preview in ${lang.name}`}
            src={src}
            sandbox="allow-scripts allow-same-origin"
            onError={() => setErrored(true)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
          />
        )}
        {errored && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 24,
              fontFamily: 'var(--tm-font)',
              color: 'var(--tm-text-2)',
              fontSize: 13,
            }}
          >
            <Icon name="alertTriangle" size={22} color="#f59e0b" />
            Could not load preview.
            <a
              href={src}
              target="_blank"
              rel="noreferrer noopener"
              style={{ color: 'var(--tm-accent)', fontSize: 12 }}
            >
              Open in new tab
            </a>
          </div>
        )}
      </div>
    </AppDialog>
  );
}
