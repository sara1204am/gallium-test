interface ProgressBarProps {
  active?: boolean;
  label?: string;
}

/** Top indeterminate progress bar, shown during async submits. */
export function ProgressBar({ active, label = 'Loading' }: ProgressBarProps) {
  if (!active) return null;
  return <div className="auth-progress" role="progressbar" aria-label={label} />;
}
