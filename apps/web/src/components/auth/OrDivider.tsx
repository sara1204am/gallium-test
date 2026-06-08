/** Centered "or" pill divider. */
export function OrDivider({ label = 'or' }: { label?: string }) {
  return (
    <div className="or-divider">
      <span className="or-pill">{label}</span>
    </div>
  );
}
