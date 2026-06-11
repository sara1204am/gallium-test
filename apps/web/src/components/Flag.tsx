import { flagCountryForLang } from '@/lib/format/language-flags';

export interface FlagProps {
  /** BCP-47 language code (`en`, `es`, `pt-BR`, …). */
  code: string;
  /** Optional accessible name override; defaults to the code itself. */
  title?: string;
  /** Height in pixels — width is auto (4:3 aspect from the source SVG). */
  height?: number;
  className?: string;
}

/**
 * Renders a country flag as an inline <img>. We use <img> over a CSS
 * background-image so the rendering is identical on every browser/OS (no
 * dependency on the host emoji font, no CSS-loader URL rewriting, no
 * `:before { content: " " }` quirks).
 */
export function Flag({ code, title, height = 14, className }: FlagProps) {
  const country = flagCountryForLang(code);
  const alt = title ?? code.toUpperCase();
  if (!country) {
    return (
      <span
        className={className}
        role="img"
        aria-label={alt}
        title={alt}
        style={{ display: 'inline-block', width: height * (4 / 3), height }}
      />
    );
  }
  return (
    <img
      src={`/flags/4x3/${country}.svg`}
      alt={alt}
      title={alt}
      width={height * (4 / 3)}
      height={height}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    />
  );
}
