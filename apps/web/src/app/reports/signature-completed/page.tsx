'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

// Public landing page for DocuSeal's `completed_redirect_url`. It is opened in a
// popup window via `window.open(...)` by the signature modal, so once the signer
// finishes we try to close it automatically and return focus to the app — where
// the modal flips to "signed" (via pull-reconcile + WS/polling) and offers the
// signed PDF download. Allow-listed in `middleware.ts` (unauthenticated).
export default function SignatureCompletedPage() {
  const t = useTranslations('reports.docuseal');
  const [stillOpen, setStillOpen] = useState(false);

  useEffect(() => {
    // Give the user a moment to read the confirmation, then self-close. Window
    // close() only works for script-opened windows (which this is); if the browser
    // blocks it we reveal a manual close button instead.
    const timer = setTimeout(() => {
      window.close();
      setStillOpen(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        textAlign: 'center',
        padding: 24,
      }}
    >
      <i className="pi pi-check-circle" style={{ fontSize: 48, color: '#16a34a' }} />
      <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>{t('completedTitle')}</h1>
      <p style={{ color: '#475569', maxWidth: 420, margin: 0 }}>{t('completedBody')}</p>
      {stillOpen && (
        <button
          type="button"
          onClick={() => window.close()}
          style={{
            marginTop: 8,
            padding: '8px 18px',
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          {t('closeWindow')}
        </button>
      )}
    </div>
  );
}
