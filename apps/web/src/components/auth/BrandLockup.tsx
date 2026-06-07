interface BrandLockupProps {
  /** Platform name (defaults to "Gallium"). */
  name: string;
  /** Sub-label under the wordmark, e.g. "Staff workspace". */
  sub?: string;
  /** Optional horizontal logo URL (system branding). When set, replaces the gradient mark + wordmark. */
  logoUrl?: string | null;
}

/** Gradient "G" mark + wordmark + sub-label. Falls back to a system logo when configured. */
export function BrandLockup({ name, sub, logoUrl }: BrandLockupProps) {
  if (logoUrl) {
    // biome-ignore lint/performance/noImgElement: branding logos are arbitrary external URLs.
    return <img src={logoUrl} alt={name} style={{ maxHeight: 38 }} />;
  }
  return (
    <span className="brand-lockup">
      <span className="brand-mark">{name.charAt(0).toUpperCase()}</span>
      <span>
        <span className="brand-name">{name}</span>
        {sub && <span className="brand-name-sub">{sub}</span>}
      </span>
    </span>
  );
}
