// CategoryDot — colored dot + category label per tmp/library/library-table.jsx.
// Renders an em-dash when the category is null. Color is paired with text (a11y:
// color is never the sole signal).

import { CATEGORY_COLORS } from '@/lib/library-constants';

export interface CategoryDotProps {
  category: string | null;
}

export function CategoryDot({ category }: CategoryDotProps) {
  const color = (category && CATEGORY_COLORS[category]) || '#64748b';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 12.5,
        fontWeight: 500,
        color: 'var(--lib-fg)',
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, borderRadius: 2, background: color, flexShrink: 0 }}
      />
      {category || '—'}
    </span>
  );
}
