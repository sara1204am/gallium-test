// Placeholder — the ONLY allowed stand-in for real imagery (document previews,
// photos, library/cert thumbnails): a 45° striped block with a monospace
// caption (spec §3.4). Never draw fake content.
import { Icon } from './Icon';

export interface PlaceholderProps {
  /** Monospace caption (e.g. a filename or "PREVIEW"). */
  label?: React.ReactNode;
  /** Block height in px. */
  h?: number;
  icon?: string;
}

export function Placeholder({ label, h = 140, icon }: PlaceholderProps) {
  return (
    <div
      style={{
        height: h,
        borderRadius: 'var(--r-md)',
        background:
          'repeating-linear-gradient(45deg, var(--bg-secondary), var(--bg-secondary) 10px, var(--bg-tertiary) 10px, var(--bg-tertiary) 20px)',
        display: 'grid',
        placeItems: 'center',
        color: 'var(--fg-muted)',
        border: '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        {icon ? <Icon name={icon} size={26} /> : null}
        {label ? (
          <span className="mono" style={{ fontSize: 11 }}>
            {label}
          </span>
        ) : null}
      </div>
    </div>
  );
}
