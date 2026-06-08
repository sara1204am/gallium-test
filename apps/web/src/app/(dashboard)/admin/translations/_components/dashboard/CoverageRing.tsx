import { getCoverageColor } from '../ui';

export interface CoverageRingProps {
  pct: number;
  size?: number;
}

/**
 * SVG coverage ring — 80x80, r=30, stroke 7, rotated -90° so 0% is the top.
 * Copied verbatim from `tm-screen1.jsx` lines 6–21.
 */
export function CoverageRing({ pct, size = 80 }: CoverageRingProps) {
  const r = 30;
  const cx = 40;
  const cy = 40;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  const color = getCoverageColor(pct);
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" role="img" aria-label={`Coverage ${pct}%`}>
      <title>{`Coverage ${pct}%`}</title>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e9ecf3" strokeWidth={7} />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={7}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: 'stroke-dasharray 0.8s ease' }}
      />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dy="0.35em"
        style={{
          fontSize: 16,
          fontWeight: 700,
          fill: 'var(--tm-text)',
          fontFamily: 'var(--tm-font)',
        }}
      >
        {pct}%
      </text>
    </svg>
  );
}
