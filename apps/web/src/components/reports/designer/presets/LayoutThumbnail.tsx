'use client';
import type { CanvasElement } from '@ga10/shared';
import { lighten } from './header-footer-presets';

// Generic, data-free preview of a layout: draws each CanvasElement as a scaled,
// absolutely-positioned box rendered per type (KPI / chart / table / text / shape /
// image). Not a real render — a structural mockup, the same idea as the header/
// footer CSS thumbnails but derived automatically from the built elements, so every
// gallery layout gets a faithful-enough preview with zero per-layout artwork.

const PAGE_W = 595;
const PAGE_H = 842;

export function LayoutThumbnail({ elements, width = 220 }: { elements: CanvasElement[]; width?: number }) {
  const scale = width / PAGE_W;
  const height = PAGE_H * scale;

  return (
    <div
      aria-hidden
      style={{
        position: 'relative',
        width,
        height,
        background: '#ffffff',
        borderRadius: 6,
        overflow: 'hidden',
        boxShadow: 'inset 0 0 0 1px var(--color-border, #e5e7eb)',
      }}
    >
      {elements.map((e) => (
        <div
          key={e.id}
          style={{
            position: 'absolute',
            left: e.x * scale,
            top: e.y * scale,
            width: Math.max(1, e.w * scale),
            height: Math.max(1, e.h * scale),
          }}
        >
          <ElementMock el={e} scale={scale} />
        </div>
      ))}
    </div>
  );
}

function ElementMock({ el, scale }: { el: CanvasElement; scale: number }) {
  const s = el.style ?? {};
  const radius = (s.borderRadius ?? 0) * scale;

  switch (el.type) {
    case 'shape':
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            background: s.backgroundColor ?? 'transparent',
            borderRadius: radius || undefined,
            boxShadow: s.borderColor && s.borderWidth ? `inset 0 0 0 1px ${s.borderColor}` : undefined,
          }}
        />
      );

    case 'text': {
      // Title-ish (big/bold) → solid dark bar; body → faint bar.
      const big = (s.fontSize ?? 12) >= 15 || s.fontWeight === 'bold';
      const color = s.color && s.color !== '#000000' ? s.color : big ? '#374151' : '#cbd5e1';
      const barH = Math.max(2, Math.min(el.h * scale, (s.fontSize ?? 12) * scale));
      return (
        <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
          <div style={{ width: '85%', height: barH, background: color, borderRadius: barH, opacity: big ? 0.9 : 0.7 }} />
        </div>
      );
    }

    case 'number': {
      const color = s.color ?? '#111827';
      const barH = Math.max(3, Math.min(el.h * scale, (s.fontSize ?? 20) * scale));
      return (
        <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
          <div style={{ width: '60%', height: barH, background: color, borderRadius: 2, opacity: 0.9 }} />
        </div>
      );
    }

    case 'image':
      return (
        <div
          style={{
            width: '100%', height: '100%', background: '#eef2f7', borderRadius: radius || 2,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <i className="pi pi-image" style={{ fontSize: Math.max(8, el.w * scale * 0.25), color: '#9ca3af' }} />
        </div>
      );

    case 'chart':
      return <ChartMock type={String(el.props.chartType ?? 'bar')} color={String(el.props.baseColor ?? '#2563eb')} />;

    case 'table':
      return <TableMock striped={el.props.striped !== false} />;

    case 'pivot':
      return <TableMock striped={false} />;

    case 'qr':
    case 'barcode':
      return <div style={{ width: '100%', height: '100%', background: '#e5e7eb', borderRadius: 2 }} />;

    default:
      return <div style={{ width: '100%', height: '100%', background: '#f1f5f9', borderRadius: 2 }} />;
  }
}

function ChartMock({ type, color }: { type: string; color: string }) {
  if (type === 'pie' || type === 'doughnut') {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            width: '70%', aspectRatio: '1 / 1', borderRadius: '50%',
            background: `conic-gradient(${color} 0 35%, ${lighten(color, 0.4)} 35% 62%, ${lighten(color, 0.7)} 62% 100%)`,
            ...(type === 'doughnut' ? { WebkitMaskImage: 'radial-gradient(circle, transparent 40%, #000 41%)', maskImage: 'radial-gradient(circle, transparent 40%, #000 41%)' } : {}),
          }}
        />
      </div>
    );
  }
  if (type === 'line') {
    return (
      <svg aria-hidden="true" role="img" width="100%" height="100%" viewBox="0 0 100 60" preserveAspectRatio="none" style={{ display: 'block' }}>
        <polyline points="2,48 22,30 42,38 62,16 82,24 98,8" fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    );
  }
  // bar (default)
  const bars = [{ k: 'b1', h: 55 }, { k: 'b2', h: 80 }, { k: 'b3', h: 40 }, { k: 'b4', h: 95 }, { k: 'b5', h: 65 }, { k: 'b6', h: 75 }];
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6%', height: '100%', padding: '0 4%' }}>
      {bars.map((b, i) => (
        <div key={b.k} style={{ flex: 1, height: `${b.h}%`, background: i % 2 ? lighten(color, 0.35) : color, borderRadius: '2px 2px 0 0' }} />
      ))}
    </div>
  );
}

function TableMock({ striped }: { striped: boolean }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', boxShadow: 'inset 0 0 0 1px #eef0f3' }}>
      <div style={{ height: '16%', minHeight: 5, background: '#f1f5f9', boxShadow: 'inset 0 -1px 0 #e5e7eb' }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].map((k, i) => (
          <div key={k} style={{ flex: 1, background: striped && i % 2 ? '#fafbfc' : '#ffffff', boxShadow: 'inset 0 -1px 0 #f1f3f5' }} />
        ))}
      </div>
    </div>
  );
}
