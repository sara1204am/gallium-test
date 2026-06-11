interface PortalPreviewProps {
  layout: 'split-card' | 'centered-card';
  gradientFrom: string;
  gradientTo: string;
  imageUrls: string[];
  overlayText: string;
}

export function PortalPreview({ layout, gradientFrom, gradientTo, imageUrls, overlayText }: PortalPreviewProps) {
  const bg = imageUrls[0]
    ? `url(${imageUrls[0]}) center/cover`
    : `linear-gradient(150deg, ${gradientFrom}, ${gradientTo})`;

  const card = (
    <div style={{ width: 120, padding: 10, background: '#fff', borderRadius: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
      <div style={{ height: 6, width: '70%', background: '#0f172a22', borderRadius: 2 }} />
      <div style={{ marginTop: 6, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 4, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 8, height: 12, background: '#2563eb', borderRadius: 2 }} />
    </div>
  );

  const overlay = overlayText ? (
    <div
      style={{
        position: 'absolute',
        left: '14%',
        bottom: '14%',
        width: '72%',
        padding: 8,
        background: 'rgba(0,0,0,0.48)',
        backdropFilter: 'blur(6px)',
        color: '#fff',
        fontStyle: 'italic',
        fontSize: 9,
        textAlign: 'center',
        borderRadius: 4,
      }}
    >
      {overlayText}
    </div>
  ) : null;

  return (
    <div
      style={{
        width: 360,
        height: 230,
        borderRadius: 10,
        overflow: 'hidden',
        border: '1px solid var(--color-border)',
        display: 'flex',
      }}
    >
      {layout === 'split-card' && (
        <>
          <div
            style={{
              flex: 1,
              height: '100%',
              position: 'relative',
              background: bg,
            }}
          >
            {overlay}
          </div>
          <div style={{ width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {card}
          </div>
        </>
      )}
      {layout === 'centered-card' && (
        <div
          style={{
            flex: 1,
            position: 'relative',
            background: bg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: 'rgba(255,255,255,0.9)',
              padding: 10,
              borderRadius: 4,
              backdropFilter: 'blur(8px)',
            }}
          >
            {card}
          </div>
        </div>
      )}
    </div>
  );
}
