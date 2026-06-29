'use client';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { RecognizedBlock, RecognizedBbox } from '@ga10/shared';

interface Props {
  previewImage: string;
  previewMimeType?: string;
  blocks: RecognizedBlock[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSetBbox: (id: string, bbox: RecognizedBbox) => void;
}

interface LiveState {
  id: string;
  bbox: RecognizedBbox;
}

const HANDLE_DEFS = [
  { id: 'nw', sx: 0,   sy: 0   },
  { id: 'n',  sx: 0.5, sy: 0   },
  { id: 'ne', sx: 1,   sy: 0   },
  { id: 'e',  sx: 1,   sy: 0.5 },
  { id: 'se', sx: 1,   sy: 1   },
  { id: 's',  sx: 0.5, sy: 1   },
  { id: 'sw', sx: 0,   sy: 1   },
  { id: 'w',  sx: 0,   sy: 0.5 },
] as const;

const HANDLE_CURSOR: Record<string, string> = {
  nw: 'nw-resize', n: 'n-resize', ne: 'ne-resize',
  e: 'e-resize', se: 'se-resize', s: 's-resize',
  sw: 'sw-resize', w: 'w-resize',
};

function confidenceColor(confidence: number): string {
  if (confidence < 0.5) return '#ef4444'; // danger
  if (confidence < 0.8) return '#f59e0b'; // warning
  return '#3b82f6'; // primary
}

export function DocumentPreviewOverlay({ previewImage, previewMimeType = 'image/png', blocks, selectedId, onSelect, onSetBbox }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [live, setLive] = useState<LiveState | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  function startInteraction(e: React.MouseEvent, block: RecognizedBlock, mode: string) {
    const rect = rootRef.current?.getBoundingClientRect();
    const W = rect?.width ?? 1;
    const H = rect?.height ?? 1;
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...block.bbox };
    let current: RecognizedBbox = { ...orig };
    const MIN = 0.02;
    const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

    function onMove(ev: MouseEvent) {
      const dx = (ev.clientX - startX) / W;
      const dy = (ev.clientY - startY) / H;
      let { x, y, w, h } = orig;
      if (mode === 'move') {
        x = orig.x + dx;
        y = orig.y + dy;
      } else {
        if (mode.includes('e')) w = Math.max(MIN, orig.w + dx);
        if (mode.includes('s')) h = Math.max(MIN, orig.h + dy);
        if (mode.includes('w')) { w = Math.max(MIN, orig.w - dx); x = orig.x + orig.w - w; }
        if (mode.includes('n')) { h = Math.max(MIN, orig.h - dy); y = orig.y + orig.h - h; }
      }
      x = clamp01(x);
      y = clamp01(y);
      w = Math.min(w, 1 - x);
      h = Math.min(h, 1 - y);
      current = { x, y, w, h };
      setLive({ id: block.id, bbox: current });
    }

    abortRef.current?.abort();             // cancel any prior interaction
    const ac = new AbortController();
    abortRef.current = ac;

    function onUp() {
      ac.abort();                          // removes both listeners via the signal
      abortRef.current = null;
      setLive(null);
      onSetBbox(block.id, current);
    }

    window.addEventListener('mousemove', onMove, { signal: ac.signal });
    window.addEventListener('mouseup', onUp, { signal: ac.signal });
  }

  return (
    <div
      ref={rootRef}
      data-testid="overlay-root"
      style={{ position: 'relative', display: 'inline-block', width: '100%' }}
    >
      <img
        src={`data:${previewMimeType};base64,${previewImage}`}
        alt="document preview"
        style={{ display: 'block', width: '100%' }}
      />
      {blocks.map((block) => {
        const bbox = live?.id === block.id ? live.bbox : block.bbox;
        const isSelected = block.id === selectedId;
        const borderColor = confidenceColor(block.confidence);

        return (
          <div
            key={block.id}
            data-testid="bbox"
            style={{
              position: 'absolute',
              left: `${bbox.x * 100}%`,
              top: `${bbox.y * 100}%`,
              width: `${bbox.w * 100}%`,
              height: `${bbox.h * 100}%`,
              border: `2px solid ${borderColor}`,
              backgroundColor: isSelected ? `${borderColor}22` : 'transparent',
              boxSizing: 'border-box',
              cursor: 'move',
            }}
            onMouseDown={(e) => {
              onSelect(block.id);
              startInteraction(e, block, 'move');
            }}
          >
            {isSelected && HANDLE_DEFS.map(({ id: hid, sx, sy }) => (
              <div
                key={hid}
                data-testid={`handle-${hid}-${block.id}`}
                style={{
                  position: 'absolute',
                  left: `calc(${sx * 100}% - 4px)`,
                  top: `calc(${sy * 100}% - 4px)`,
                  width: 8,
                  height: 8,
                  backgroundColor: borderColor,
                  cursor: HANDLE_CURSOR[hid],
                  boxSizing: 'border-box',
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  startInteraction(e, block, hid);
                }}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
