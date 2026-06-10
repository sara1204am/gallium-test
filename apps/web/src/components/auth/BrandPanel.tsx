import { Fragment } from 'react';
import { BrandArt } from './BrandArt';

export interface BrandStat {
  value: string;
  label: string;
}

export interface BrandPanelProps {
  monogram: string;
  pill: string;
  headline: string;
  sub: string;
  stats: BrandStat[];
  /** Admin-uploaded login image (system settings). When set, it covers the gradient art. */
  imageUrl?: string | null;
  /** Admin overlay caption, shown only when imageUrl is set. */
  overlayText?: string | null;
}

/**
 * Full-height brand art column (split layouts, ≥1024px). Renders the generated
 * gradient panel + marketing overlay by default; when a system-branding image
 * is configured it shows that photo with the admin overlay caption instead —
 * preserving the existing admin-image feature.
 */
export function BrandPanel({ monogram, pill, headline, sub, stats, imageUrl, overlayText }: BrandPanelProps) {
  if (imageUrl) {
    return (
      <div className="auth-brand-col">
        {/* biome-ignore lint/performance/noImgElement: admin login images are arbitrary external URLs. */}
        <img
          src={imageUrl}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
        {overlayText && (
          <div
            style={{
              position: 'absolute',
              left: '12%',
              right: '12%',
              bottom: '12%',
              padding: 16,
              background: 'rgba(0,0,0,0.48)',
              backdropFilter: 'blur(6px)',
              color: '#fff',
              fontStyle: 'italic',
              textAlign: 'center',
              borderRadius: 12,
            }}
          >
            {overlayText}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="auth-brand-col">
      <BrandArt monogram={monogram} />
      <div className="brand-overlay">
        <span className="brand-pill">
          <span className="live-dot" /> {pill}
        </span>
        <div>
          <div className="brand-headline">{headline}</div>
          <p className="brand-sub">{sub}</p>
        </div>
        <div className="brand-foot">
          {stats.map((s, i) => (
            <Fragment key={s.label}>
              <span className="brand-stat">
                <b>{s.value}</b>
                {s.label}
              </span>
              {i < stats.length - 1 && <span className="brand-divider" aria-hidden="true" />}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
