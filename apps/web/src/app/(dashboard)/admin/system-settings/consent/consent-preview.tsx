'use client';

interface ConsentPreviewProps {
  cardBg: string;
  cardFg: string;
  accentColor: string;
  borderColor: string;
  fontFamily: string;
  showLogo: boolean;
  bannerUrl: string | null;
}

export function ConsentPreview({
  cardBg,
  cardFg,
  accentColor,
  borderColor,
  fontFamily,
  showLogo,
  bannerUrl,
}: ConsentPreviewProps) {
  return (
    <div style={{
      width: 300, background: cardBg, color: cardFg,
      border: `1px solid ${borderColor}`, borderRadius: 10, overflow: 'hidden', fontFamily,
    }}>
      <div style={{
        height: 80,
        background: bannerUrl ? `url(${bannerUrl}) center/cover` : 'linear-gradient(135deg,#cbd5e1,#94a3b8)',
      }} />
      <div style={{ padding: 14 }}>
        {showLogo && (
          <div style={{
            width: 34, height: 34, borderRadius: 7, background: accentColor, color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, marginBottom: 8,
          }}>G</div>
        )}
        <p style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>Staff Terms & Conditions</p>
        <p style={{ margin: '2px 0 10px', fontSize: 11, opacity: 0.6 }}>v2.4 · May 2026</p>
        <div style={{
          background: `${cardFg}08`, border: `1px solid ${borderColor}`,
          borderRadius: 6, padding: 8, fontSize: 11,
        }}>
          <ol style={{ margin: 0, paddingLeft: 16 }}>
            <li>Maintain confidentiality of beneficiary data.</li>
            <li>Report incidents within 24 hours.</li>
            <li>Use approved tools only.</li>
          </ol>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          <button type="button" style={{ flex: 1, padding: '6px 10px', background: 'transparent', border: `1px solid ${borderColor}`, borderRadius: 4, color: cardFg, fontSize: 11, cursor: 'default' }}>Decline</button>
          <button type="button" style={{ flex: 1, padding: '6px 10px', background: accentColor, color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, cursor: 'default' }}>Accept & Continue</button>
        </div>
      </div>
    </div>
  );
}
