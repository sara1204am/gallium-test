// Layout helpers — thin wrappers over the portal.css layout classes
// (.wrap/.stack/.row/.grid/.page-head/.breadcrumb). `Stack`, `Row` and `Grid`
// accept a `gap` (px) since the base classes set display only.
import { Icon } from './Icon';

interface BoxProps {
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/** Centered page container (`.wrap`). */
export function Wrap({ className = '', style, children }: BoxProps) {
  return (
    <div className={`wrap ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}

/** Vertical flex stack (`.stack`). */
export function Stack({ gap, className = '', style, children }: BoxProps & { gap?: number }) {
  return (
    <div className={`stack ${className}`.trim()} style={{ gap, ...style }}>
      {children}
    </div>
  );
}

/** Horizontal flex row (`.row`). */
export function Row({ gap, className = '', style, children }: BoxProps & { gap?: number }) {
  return (
    <div className={`row ${className}`.trim()} style={{ gap, ...style }}>
      {children}
    </div>
  );
}

/** CSS grid (`.grid`). Pass `cols` for a fixed count or `min` for an
 *  intrinsic `repeat(auto-fill, minmax(<min>, 1fr))` reflow grid. */
export function Grid({
  gap = 16,
  cols,
  min,
  className = '',
  style,
  children,
}: BoxProps & { gap?: number; cols?: number; min?: number }) {
  const gridTemplateColumns = cols
    ? `repeat(${cols}, 1fr)`
    : min
      ? `repeat(auto-fill, minmax(${min}px, 1fr))`
      : undefined;
  return (
    <div className={`grid ${className}`.trim()} style={{ gap, gridTemplateColumns, ...style }}>
      {children}
    </div>
  );
}

/** Page header band (`.page-head`): title block on the left, actions right. */
export function PageHead({
  title,
  subtitle,
  actions,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`page-head ${className}`.trim()}>
      <div>
        <h1 className="h-page">{title}</h1>
        {subtitle ? <p className="t-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="row" style={{ gap: 8 }}>{actions}</div> : null}
    </div>
  );
}

export interface BreadcrumbItem {
  label: React.ReactNode;
  href?: string;
}

/** Breadcrumb trail (`.breadcrumb`) with chevron separators. */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      {items.map((item, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {i > 0 ? <Icon name="chevRight" size={13} /> : null}
          {item.href ? <a href={item.href}>{item.label}</a> : <span>{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}
