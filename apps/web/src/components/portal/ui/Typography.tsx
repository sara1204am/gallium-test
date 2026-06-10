// Typography helpers — thin elements applying the portal.css type classes
// (.h-page/.h-sec/.h-card/.t-muted/.t-sec/.t-sm/.t-xs/.mono). Keeps screens
// from sprinkling raw class strings and guarantees the right element tag.
import type { ElementType } from 'react';

interface TypoProps {
  as?: ElementType;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

function make(defaultTag: ElementType, baseClass: string) {
  return function Typo({ as, className = '', style, children }: TypoProps) {
    const Tag = as ?? defaultTag;
    return (
      <Tag className={`${baseClass} ${className}`.trim()} style={style}>
        {children}
      </Tag>
    );
  };
}

/** Page-level heading (`.h-page`). */
export const PageTitle = make('h1', 'h-page');
/** Section heading (`.h-sec`). */
export const SectionTitle = make('h2', 'h-sec');
/** Card heading (`.h-card`). */
export const CardTitle = make('h3', 'h-card');
/** Muted body text (`.t-muted`). */
export const Muted = make('span', 't-muted');
/** Secondary body text (`.t-sec`). */
export const Secondary = make('span', 't-sec');
/** Small text (`.t-sm`). */
export const Small = make('span', 't-sm');
/** Extra-small text (`.t-xs`). */
export const XSmall = make('span', 't-xs');
/** Monospace text (`.mono`). */
export const Mono = make('span', 'mono');
