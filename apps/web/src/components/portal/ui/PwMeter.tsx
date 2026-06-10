// PwMeter — 4-segment password strength bar (ported from the auth prototype,
// screens-auth.jsx). `pwStrength` scores 0–4 from length + character classes;
// the meter fills `s` segments in the strength colour and shows a label.
//
// The four strength labels are passed in (`labels`) so callers can localize
// them; they default to English to keep the primitive usable standalone.

const COLORS = ['var(--danger)', 'var(--warning)', 'var(--info)', 'var(--success)'] as const;
const DEFAULT_LABELS = ['Weak', 'Fair', 'Good', 'Strong'] as const;

/** Heuristic 0–4 strength score matching the prototype. */
export function pwStrength(pw: string): number {
  let s = 0;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

export interface PwMeterProps {
  /** Strength score 0–4 (use `pwStrength()`). */
  s: number;
  /** Localized labels for [Weak, Fair, Good, Strong]. */
  labels?: readonly [string, string, string, string];
}

export function PwMeter({ s, labels = DEFAULT_LABELS }: PwMeterProps) {
  const clamped = Math.max(0, Math.min(4, s));
  const color = clamped > 0 ? COLORS[clamped - 1] : undefined;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', gap: 4 }}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 99,
              background: i < clamped ? color : 'var(--bg-tertiary)',
            }}
          />
        ))}
      </div>
      {clamped > 0 ? (
        <span style={{ fontSize: 12, color, fontWeight: 600, marginTop: 4, display: 'inline-block' }}>
          {labels[clamped - 1]}
        </span>
      ) : null}
    </div>
  );
}
