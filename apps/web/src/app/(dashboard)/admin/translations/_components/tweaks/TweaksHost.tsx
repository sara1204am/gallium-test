'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTweaksStore } from '../../_hooks/useTweaksStore';

/* ── internal tweak controls (ported from app/tweaks-panel.jsx + tweaks.jsx) ── */

function TweakSection({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="tm-tweaks-sect">{label}</div>
      {children}
    </>
  );
}

function TweakRow({
  label,
  value,
  children,
  inline = false,
}: {
  label: string;
  value?: string | number | null;
  children: React.ReactNode;
  inline?: boolean;
}) {
  return (
    <div className={`tm-tweaks-row${inline ? ' tm-tweaks-row--h' : ''}`}>
      <div className="tm-tweaks-lbl">
        <span>{label}</span>
        {value != null && <span>{value}</span>}
      </div>
      {children}
    </div>
  );
}

function TweakRadio({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const n = options.length;
  const idx = Math.max(0, options.indexOf(value));

  const segAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect();
    if (!r) return 0;
    const inner = r.width - 4;
    const i = Math.floor(((clientX - r.left - 2) / inner) * n);
    return Math.max(0, Math.min(n - 1, i));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    const v0 = segAt(e.clientX);
    const opts = options[v0];
    if (opts !== undefined && opts !== valueRef.current) onChange(opts);
    const move = (ev: PointerEvent) => {
      if (!trackRef.current) return;
      const v = segAt(ev.clientX);
      const opt = options[v];
      if (opt !== undefined && opt !== valueRef.current) onChange(opt);
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move as EventListener);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move as EventListener);
    window.addEventListener('pointerup', up);
  };

  return (
    <TweakRow label={label}>
      <div
        ref={trackRef}
        role="radiogroup"
        onPointerDown={onPointerDown}
        className={`tm-tweaks-seg${dragging ? ' dragging' : ''}`}
        style={{ position: 'relative' }}
      >
        <div
          className="tm-tweaks-seg-thumb"
          style={{
            left: `calc(2px + ${idx} * (100% - 4px) / ${n})`,
            width: `calc((100% - 4px) / ${n})`,
          }}
        />
        {options.map((o) => (
          // biome-ignore lint/a11y/useSemanticElements: segmented radio control with animated thumb; native <input type="radio"> cannot render this styling/content
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={o === value}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'inherit',
              font: 'inherit',
              fontWeight: 500,
              minHeight: 22,
              borderRadius: 6,
              cursor: 'pointer',
              padding: '4px 6px',
              position: 'relative',
              zIndex: 1,
            }}
          >
            {o}
          </button>
        ))}
      </div>
    </TweakRow>
  );
}

function TweakToggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="tm-tweaks-row tm-tweaks-row--h">
      <div className="tm-tweaks-lbl">
        <span>{label}</span>
      </div>
      <button
        type="button"
        className="tm-tweaks-toggle"
        role="switch"
        aria-checked={!!value}
        data-on={value ? '1' : '0'}
        onClick={() => onChange(!value)}
      >
        <i />
      </button>
    </div>
  );
}

function TweakColor({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const key = (o: string) => String(JSON.stringify(o)).toLowerCase();
  const cur = key(value);

  const __twkIsLight = (hex: string) => {
    const h = String(hex).replace('#', '');
    const x = h.length === 3 ? h.replace(/./g, (c) => c + c) : h.padEnd(6, '0');
    const n = parseInt(x.slice(0, 6), 16);
    if (Number.isNaN(n)) return true;
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return r * 299 + g * 587 + b * 114 > 148000;
  };

  return (
    <TweakRow label={label}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {options.map((o) => {
          const on = key(o) === cur;
          const light = __twkIsLight(o);
          return (
            // biome-ignore lint/a11y/useSemanticElements: color-swatch radio with a check overlay child; native <input type="radio"> cannot render this content
            <button
              key={o}
              type="button"
              className="tm-tweaks-chip"
              role="radio"
              aria-checked={on}
              data-on={on ? '1' : '0'}
              title={o}
              onClick={() => onChange(o)}
              style={{ position: 'relative', background: o }}
            >
              {on && (
                <svg
                  viewBox="0 0 14 14"
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 6,
                    left: 6,
                    width: 13,
                    height: 13,
                    filter: `drop-shadow(0 1px 1px ${light ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.5)'})`,
                  }}
                >
                  <path
                    d="M3 7.2 5.8 10 11 4.2"
                    fill="none"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    stroke={light ? 'rgba(0,0,0,0.78)' : '#fff'}
                  />
                </svg>
              )}
            </button>
          );
        })}
      </div>
    </TweakRow>
  );
}

/* ── TweaksHost ─────────────────────────────────────────────────────────────── */

export interface TweaksHostProps {
  open: boolean;
  onClose: () => void;
}

export function TweaksHost({ open, onClose }: TweaksHostProps) {
  const values = useTweaksStore((s) => s.values);
  const set = useTweaksStore((s) => s.set);
  const panelRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 16, y: 16 });
  const PAD = 16;

  const clampToViewport = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const maxRight = Math.max(PAD, window.innerWidth - w - PAD);
    const maxBottom = Math.max(PAD, window.innerHeight - h - PAD);
    offsetRef.current = {
      x: Math.min(maxRight, Math.max(PAD, offsetRef.current.x)),
      y: Math.min(maxBottom, Math.max(PAD, offsetRef.current.y)),
    };
    panel.style.right = offsetRef.current.x + 'px';
    panel.style.bottom = offsetRef.current.y + 'px';
  }, []);

  useEffect(() => {
    if (!open) return;
    clampToViewport();
    const ro = new ResizeObserver(clampToViewport);
    ro.observe(document.documentElement);
    window.addEventListener('resize', clampToViewport);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', clampToViewport);
    };
  }, [open, clampToViewport]);

  const onDragStart = (e: React.PointerEvent) => {
    const panel = panelRef.current;
    if (!panel) return;
    const r = panel.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const startRight = window.innerWidth - r.right;
    const startBottom = window.innerHeight - r.bottom;
    const move = (ev: PointerEvent) => {
      offsetRef.current = {
        x: startRight - (ev.clientX - sx),
        y: startBottom - (ev.clientY - sy),
      };
      clampToViewport();
    };
    const up = () => {
      window.removeEventListener('pointermove', move as EventListener);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move as EventListener);
    window.addEventListener('pointerup', up);
  };

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="tm-tweaks-panel"
      style={{ right: offsetRef.current.x, bottom: offsetRef.current.y }}
    >
      <div className="tm-tweaks-panel__hd" onPointerDown={onDragStart}>
        <b>Tweaks</b>
        <button
          type="button"
          className="tm-tweaks-panel__x"
          aria-label="Close tweaks"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <div className="tm-tweaks-panel__body">
        <TweakSection label="Brand" />
        <TweakColor
          label="Accent"
          value={values.accent}
          options={['#5b5ef4', '#2563eb', '#7c3aed', '#0ea5a3', '#d95220']}
          onChange={(v) => set({ accent: v })}
        />

        <TweakSection label="Density & layout" />
        <TweakRadio
          label="Row density"
          value={values.density}
          options={['comfortable', 'compact']}
          onChange={(v) => set({ density: v as 'comfortable' | 'compact' })}
        />
        <TweakRadio
          label="Default view"
          value={values.defaultView}
          options={['table', 'tree']}
          onChange={(v) => set({ defaultView: v as 'table' | 'tree' })}
        />
        <TweakToggle
          label="Collapse sidebar"
          value={values.collapsed}
          onChange={(v) => set({ collapsed: v })}
        />
      </div>
    </div>
  );
}
