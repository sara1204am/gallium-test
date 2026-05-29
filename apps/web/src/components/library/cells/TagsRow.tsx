// TagsRow — up to `max` tag chips followed by a "+N" overflow indicator.
// Mirrors tmp/library/library-table.jsx; renders an em-dash when there are no tags.

export interface TagsRowProps {
  tags: string[];
  max?: number;
}

export function TagsRow({ tags, max = 2 }: TagsRowProps) {
  if (!tags || tags.length === 0) {
    return <span style={{ color: 'var(--lib-fg-subtle)', fontSize: 12 }}>—</span>;
  }
  const vis = tags.slice(0, max);
  const rest = tags.length - max;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'center' }}>
      {vis.map((t) => (
        <span
          key={t}
          style={{
            padding: '2px 6px',
            borderRadius: 10,
            background: 'var(--lib-surface-2)',
            color: 'var(--lib-fg-muted)',
            fontSize: 11,
            fontWeight: 500,
            border: '1px solid var(--lib-border)',
            whiteSpace: 'nowrap',
          }}
        >
          {t}
        </span>
      ))}
      {rest > 0 && (
        <span style={{ fontSize: 11, color: 'var(--lib-fg-subtle)', fontWeight: 500 }}>+{rest}</span>
      )}
    </div>
  );
}
