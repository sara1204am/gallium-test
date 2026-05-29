// FormatBadge — colored format pill (PDF, DOCX, …) per tmp/library/library-table.jsx.
// Derive the `format` string upstream with `deriveFormat`; renders an em-dash for null.

import { FORMAT_COLORS } from '@/lib/library-constants';

export interface FormatBadgeProps {
  format: string | null;
}

export function FormatBadge({ format }: FormatBadgeProps) {
  if (!format) {
    return <span style={{ color: 'var(--lib-fg-subtle)', fontSize: 12 }}>—</span>;
  }
  const c = FORMAT_COLORS[format] ?? { bg: '#f1f5f9', color: '#475569' };
  return (
    <span
      title={format}
      style={{
        background: c.bg,
        color: c.color,
        padding: '2px 7px',
        borderRadius: 5,
        fontSize: 10,
        fontWeight: 800,
        letterSpacing: '.03em',
      }}
    >
      {format}
    </span>
  );
}
