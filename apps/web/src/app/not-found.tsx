import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { NotFoundBackButton } from '@/components/NotFoundBackButton';

// Global 404 surface for every unmatched route. Rendered inside the root layout,
// so it inherits the `--g-*` brand tokens (gallium.css) and the pre-paint
// `data-theme` / `data-mode` attributes — every color below is token-driven, so
// theme presets and dark mode flip automatically. Stays a Server Component:
// all motion is CSS-only; only the "go back" affordance needs the client.
export default async function NotFound() {
  const t = await getTranslations('notFound');

  return (
    <main className="nf-root">
      {/* Atmosphere — purely decorative, hidden from assistive tech. */}
      <div className="nf-atmos" aria-hidden="true">
        <div className="nf-grid" />
        <div className="nf-glow nf-glow-1" />
        <div className="nf-glow nf-glow-2" />
      </div>

      <div className="nf-content">
        {/* Oversized gradient "404"; the middle 0 is an orbiting ring. */}
        <div className="nf-code" role="img" aria-label="404">
          <span className="nf-digit">4</span>
          <span className="nf-zero">
            <span className="nf-zero-dot" />
          </span>
          <span className="nf-digit">4</span>
        </div>

        <div className="nf-card">
          <h1 className="nf-title">{t('title')}</h1>
          <p className="nf-subtitle">{t('subtitle')}</p>
          <div className="nf-actions">
            <Link href="/" className="nf-btn nf-btn-primary">
              <svg
                className="nf-btn-ico"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 10.5 12 3l9 7.5" />
                <path d="M5 9.5V21h14V9.5" />
              </svg>
              {t('goToDashboard')}
            </Link>
            <NotFoundBackButton className="nf-btn nf-btn-secondary" label={t('goBack')} />
          </div>
        </div>
      </div>
    </main>
  );
}
