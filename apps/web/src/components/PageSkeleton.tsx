export interface PageSkeletonProps {
  rows?: number;
  showHeader?: boolean;
}

export function PageSkeleton({ rows = 3, showHeader = true }: PageSkeletonProps) {
  return (
    <div className="animate-pulse space-y-4 p-6">
      {showHeader && (
        <div className="flex items-center justify-between">
          <div className="h-7 w-48 rounded" style={{ background: 'var(--color-border)' }} />
          <div className="h-9 w-32 rounded" style={{ background: 'var(--color-border)' }} />
        </div>
      )}
      {Array.from({ length: rows }).map((_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton, never reordered
        <div key={i} className="space-y-2">
          <div className="h-4 rounded" style={{ width: `${70 + (i % 3) * 10}%`, background: 'var(--color-border)' }} />
          <div className="h-4 w-1/2 rounded" style={{ background: 'var(--color-border)' }} />
        </div>
      ))}
    </div>
  );
}
