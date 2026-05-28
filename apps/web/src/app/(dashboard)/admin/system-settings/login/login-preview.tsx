'use client';

interface LoginPreviewProps {
  layout: string;
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
}

export function LoginPreview({ layout, solidColor, overlayText, imageUrls }: LoginPreviewProps) {
  const image = imageUrls[0] ?? null;
  const card = (
    <div style={{ width: 120, padding: 10, background: '#fff', borderRadius: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
      <div style={{ height: 6, width: '70%', background: '#0f172a22', borderRadius: 2 }} />
      <div style={{ marginTop: 6, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 4, height: 8, background: '#f1f5f9', borderRadius: 2 }} />
      <div style={{ marginTop: 8, height: 12, background: '#2563eb', borderRadius: 2 }} />
    </div>
  );
  const imagePanel = (
    <div style={{
      flex: 1, height: '100%', position: 'relative',
      background: image ? `url(${image}) center/cover` : 'linear-gradient(135deg,#64748b,#94a3b8)',
    }}>
      {overlayText && (
        <div style={{
          position: 'absolute', left: '14%', top: '40%', width: '72%',
          padding: 8, background: 'rgba(0,0,0,0.48)', backdropFilter: 'blur(6px)',
          color: '#fff', fontStyle: 'italic', fontSize: 9, textAlign: 'center', borderRadius: 4,
        }}>
          {overlayText}
        </div>
      )}
    </div>
  );
  return (
    <div style={{ width: 360, height: 230, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--color-border)', display: 'flex' }}>
      {layout === 'split-left' && (
        <>
          {imagePanel}
          <div style={{ width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div>
        </>
      )}
      {layout === 'split-right' && (
        <>
          <div style={{ width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div>
          {imagePanel}
        </>
      )}
      {layout === 'fullbg-modal' && (
        <div style={{ flex: 1, position: 'relative', background: image ? `url(${image}) center/cover` : 'linear-gradient(135deg,#64748b,#94a3b8)' }}>
          <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', background: 'rgba(255,255,255,0.9)', padding: 10, borderRadius: 4, backdropFilter: 'blur(8px)' }}>
            {card}
          </div>
        </div>
      )}
      {layout === 'solid-color-modal' && (
        <div style={{ flex: 1, background: solidColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{card}</div>
      )}
    </div>
  );
}
