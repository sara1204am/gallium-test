// Progress — `.progress` bar (spec §3.4). `success` swaps the fill to green.
export interface ProgressProps {
  value: number;
  max?: number;
  success?: boolean;
  height?: number;
}

export function Progress({ value, max = 100, success, height = 8 }: ProgressProps) {
  const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  return (
    <div
      className={`progress ${success ? 'success' : ''}`.trim()}
      style={{ height }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}
