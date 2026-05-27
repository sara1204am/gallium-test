export interface CoverageBarProps {
  /** 0-100 integer percentage. */
  pct: number;
  showLabel?: boolean;
  height?: number;
}

export function getCoverageColor(pct: number): string {
  if (pct >= 90) return '#16a34a';
  if (pct >= 50) return '#d97706';
  return '#dc2626';
}

/**
 * Slim coverage bar matching tm-components.jsx lines 104–123.
 */
export function CoverageBar({
  pct,
  showLabel = true,
  height = 6,
}: CoverageBarProps) {
  const clamped = Math.max(0, Math.min(100, pct));
  const color = getCoverageColor(clamped);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
      }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        style={{
          flex: 1,
          height,
          background: '#e9ecf3',
          borderRadius: 99,
          overflow: 'hidden',
          minWidth: 40,
        }}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: '100%',
            background: color,
            borderRadius: 99,
            transition: 'width 0.6s ease',
          }}
        />
      </div>
      {showLabel && (
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color,
            minWidth: 32,
            textAlign: 'right',
          }}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
}
