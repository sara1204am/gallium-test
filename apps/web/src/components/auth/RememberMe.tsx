'use client';

interface RememberMeProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

/** Remember-me switch (ported from the prototype). `role="switch"`. */
export function RememberMe({ checked, onChange, label }: RememberMeProps) {
  return (
    <button
      type="button"
      className="remember"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className={`switch${checked ? ' on' : ''}`} />
      <span className="remember-label">{label}</span>
    </button>
  );
}
