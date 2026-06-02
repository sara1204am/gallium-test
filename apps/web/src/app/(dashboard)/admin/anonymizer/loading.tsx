import { fullWidthPage } from '@/components/full-width-page';
import './anonymizer.css';

export default function Loading() {
  return (
    <main style={fullWidthPage}>
      <div className="az">
        <div className="skel" style={{ width: 220, height: 14, marginBottom: 10 }} />
        <div className="page-head">
          <div className="skel" style={{ width: 46, height: 46, borderRadius: 12 }} />
          <div className="grow">
            <div className="skel" style={{ width: 240, height: 24, marginBottom: 8 }} />
            <div className="skel" style={{ width: 460, height: 14 }} />
          </div>
        </div>
        <div className="section-gap">
          <div className="card" style={{ display: 'flex', padding: 16, gap: 24 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ flex: 1, display: 'flex', gap: 12, alignItems: 'center' }}>
                <div className="skel" style={{ width: 36, height: 36, borderRadius: 9 }} />
                <div className="grow">
                  <div className="skel" style={{ width: 60, height: 22, marginBottom: 6 }} />
                  <div className="skel" style={{ width: 90, height: 11 }} />
                </div>
              </div>
            ))}
          </div>
          <div className="az-split">
            <div className="card" style={{ height: 420 }}>
              <div className="card__body">
                <div className="skel" style={{ width: '100%', height: 40, marginBottom: 16 }} />
                <div className="skel" style={{ width: '100%', height: 40, marginBottom: 16 }} />
                <div className="skel" style={{ width: '60%', height: 40 }} />
              </div>
            </div>
            <div className="card" style={{ height: 420 }}>
              <div className="card__body">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="skel" style={{ width: '100%', height: 36, marginBottom: 12 }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
