// `Icon` — thin wrapper over PrimeIcons (`<i className="pi pi-…" />`).
//
// The redesign prototype refers to icons by friendly names (e.g. `search`,
// `star`, `chevRight`). This maps those names onto the project's PrimeIcons
// classes so callers stay design-aligned without hardcoding `pi pi-*` strings
// everywhere. Icons are decorative (`aria-hidden`); the surrounding button /
// control supplies the accessible label.
import type { CSSProperties } from 'react';

/** Friendly design icon names mapped to PrimeIcons class suffixes. */
const ICON_MAP = {
  search: 'search',
  plus: 'plus',
  x: 'times',
  check: 'check',
  star: 'star',
  starFill: 'star-fill',
  download: 'download',
  upload: 'upload',
  edit: 'pencil',
  trash: 'trash',
  eye: 'eye',
  link: 'link',
  externalLink: 'external-link',
  filter: 'filter',
  sliders: 'sliders-h',
  grid: 'th-large',
  list: 'list',
  file: 'file',
  video: 'video',
  image: 'image',
  music: 'volume-up',
  package: 'box',
  chevDown: 'chevron-down',
  chevRight: 'chevron-right',
  chevLeft: 'chevron-left',
  arrowUp: 'arrow-up',
  arrowDown: 'arrow-down',
  copy: 'copy',
  tag: 'tag',
  folder: 'folder',
  undo: 'undo',
  sparkles: 'sparkles',
  barChart: 'chart-bar',
  moreH: 'ellipsis-h',
  spinner: 'spin pi-spinner',
} as const;

export type IconName = keyof typeof ICON_MAP;

export interface IconProps {
  /** Friendly design icon name. */
  name: IconName;
  /** Font size in px (PrimeIcons scale with `font-size`). Defaults to 16. */
  size?: number;
  /** Optional explicit color; defaults to `currentColor`. */
  color?: string;
  className?: string;
  style?: CSSProperties;
}

export function Icon({ name, size = 16, color, className, style }: IconProps) {
  const piClass = ICON_MAP[name];
  return (
    <i
      aria-hidden="true"
      className={`pi pi-${piClass}${className ? ` ${className}` : ''}`}
      style={{ fontSize: size, color, lineHeight: 1, ...style }}
    />
  );
}
