export type KeyPathSize = 'sm' | 'md';

export interface KeyPathDisplayProps {
  keyPath: string;
  size?: KeyPathSize;
}

/**
 * Mono-font keyPath renderer matching tm-components.jsx lines 125–139:
 * namespace part dim, last segment bold.
 */
export function KeyPathDisplay({ keyPath, size = 'sm' }: KeyPathDisplayProps) {
  const parts = keyPath.split('.');
  const key = parts[parts.length - 1] ?? '';
  const ns = parts.slice(0, -1).join('.');
  const monoStyle = {
    fontFamily: 'var(--tm-mono)',
    fontSize: size === 'sm' ? 12 : 13,
  } as const;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        gap: 0,
        minWidth: 0,
      }}
    >
      {ns && (
        <span
          style={{
            ...monoStyle,
            color: 'var(--tm-text-3)',
            fontWeight: 400,
          }}
        >
          {ns}.
        </span>
      )}
      <span
        style={{
          ...monoStyle,
          color: 'var(--tm-text)',
          fontWeight: 500,
        }}
      >
        {key}
      </span>
    </span>
  );
}
