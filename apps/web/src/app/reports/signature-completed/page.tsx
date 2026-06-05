import { getTranslations } from 'next-intl/server';

// Public landing page for DocuSeal's `completed_redirect_url`. Reachable by an
// unauthenticated external browser after the signer finishes in the embedded
// DocuSeal flow, so it lives at the app root (outside the authed `(dashboard)`
// AppShell) and is allow-listed in `middleware.ts`. The real signed state is
// confirmed by the webhook + WS/polling — this page never marks anything signed.
export default async function SignatureCompletedPage() {
  const t = await getTranslations('reports.docuseal');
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
    </div>
  );
}
