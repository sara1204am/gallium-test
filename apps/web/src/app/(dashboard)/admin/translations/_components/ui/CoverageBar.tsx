export interface CoverageBarProps {
  /** 0-100 integer percentage. */
  pct: number;
  showLabel?: boolean;
  height?: number;
  /** Fixed track width in px (prototype default 120). When omitted the track flexes to fill its container. */
  width?: number;
}

export function getCoverageColor(pct: number): string {
  // Aligned to the prototype `CoverageBar` thresholds (ui.jsx lines 164-165):
  // >=95 success, >=70 accent, >=40 warning, else danger.
  if (pct >= 95) return 'var(--tm-success)';
  if (pct >= 70) return 'var(--tm-accent)';
  if (pct >= 40) return 'var(--tm-warning)';
  return 'var(--tm-danger)';
}

/**
 * Slim coverage bar — pixel-matched to the prototype `CoverageBar`
 * (translations_editor_v2/app/ui.jsx lines 163-174): 6px track on
 * `--tm-border-light`, rounded fill in the threshold colour, mono % label.
 */
export function CoverageBar({ pct, showLabel = true, height = 6, width }: CoverageBarProps) {
  const clamped = Math.max(0, Math.min(100, pct));
  const color = getCoverageColor(clamped);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        // Prototype: fixed track width + 44px label gutter when labelled, else just the track.
        width: width != null ? (showLabel ? width + 44 : width) : undefined,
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
          background: 'var(--tm-border-light)',
          borderRadius: 99,
          overflow: 'hidden',
          minWidth: width != null ? undefined : 40,
        }}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: '100%',
            background: color,
            borderRadius: 99,
            transition: 'width 0.4s ease',
          }}
        />
      </div>
      {showLabel && (
        <span
          className="mono"
          style={{
            fontFamily: 'var(--tm-mono)',
            fontSize: 12,
            fontWeight: 600,
            color,
            minWidth: 36,
            textAlign: 'right',
          }}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
}
