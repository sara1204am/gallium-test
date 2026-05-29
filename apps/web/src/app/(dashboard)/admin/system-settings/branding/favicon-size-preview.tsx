'use client';

const SIZES = [512, 192, 180, 32, 16] as const;

export function FaviconSizePreview({ src }: { src: string | null }) {
  const maxBox = 64;
  const scale = (s: number) => Math.max(12, (s / 512) * maxBox);
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      {SIZES.map((s) => (
        <div key={s} style={{ textAlign: 'center' }}>
          <div style={{
            width: scale(s), height: scale(s),
            border: '1px solid var(--color-border)', borderRadius: 3,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--color-surface, #f8fafc)',
          }}>
            {src
              ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              : <span style={{ fontSize: scale(s) * 0.5, fontWeight: 700, color: 'var(--color-primary)' }}>G</span>
            }
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--color-muted)' }}>{s}px</p>
        </div>
      ))}
    </div>
  );
}
