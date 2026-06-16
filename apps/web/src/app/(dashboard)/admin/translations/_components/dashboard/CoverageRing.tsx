import { getCoverageColor } from '../ui';

export interface CoverageRingProps {
  pct: number;
  size?: number;
  /** Small caption rendered under the percentage (prototype "overall"). */
  label?: string;
}

/**
 * SVG coverage ring — pixel-matched to the prototype `CoverageRing`
 * (translations_editor_v2/app/ui.jsx lines 176-195). Size-relative geometry
 * (stroke 8, r = (size-stroke)/2), rotated -90° so 0% starts at the top, track
 * on `--tm-border-light`, fill in the threshold colour, centred % + caption.
 */
export function CoverageRing({ pct, size = 80, label }: CoverageRingProps) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const color = getCoverageColor(pct);
  return (
    <div
      style={{ position: 'relative', width: size, height: size }}
      role="img"
      aria-label={`Coverage ${pct}%`}
    >
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--tm-border-light)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          style={{
            fontSize: size * 0.26,
            fontWeight: 700,
            color: 'var(--tm-text)',
            lineHeight: 1,
            fontFamily: 'var(--tm-font)',
          }}
        >
          {pct}
          <span style={{ fontSize: size * 0.14 }}>%</span>
        </span>
        {label && (
          <span style={{ fontSize: 10, color: 'var(--tm-text-3)', marginTop: 2 }}>{label}</span>
        )}
      </div>
    </div>
  );
}
