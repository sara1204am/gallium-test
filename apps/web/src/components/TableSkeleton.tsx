export interface TableSkeletonProps {
  rows?: number;
  cols?: number;
}

export function TableSkeleton({ rows = 5, cols = 4 }: TableSkeletonProps) {
  return (
    <div className="animate-pulse w-full overflow-hidden rounded" style={{ border: '1px solid var(--color-border)' }}>
      {/* header row */}
      <div className="flex gap-4 px-4 py-3" style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-border)' }}>
        {Array.from({ length: cols }).map((_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton
          <div key={i} className="h-4 flex-1 rounded" style={{ background: 'var(--color-muted)' }} />
        ))}
      </div>
      {/* data rows */}
      {Array.from({ length: rows }).map((_, row) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton
          key={row}
          className="flex gap-4 px-4 py-3"
          style={{ borderBottom: '1px solid var(--color-border)' }}
        >
          {Array.from({ length: cols }).map((_, col) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton
            <div
              key={col}
              className="h-4 flex-1 rounded"
              style={{ background: 'var(--color-border)', opacity: 1 - row * 0.1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
