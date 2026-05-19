'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

type AnnotationTool = 'rect' | 'text';

interface RectAnnotation {
  type: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface TextAnnotation {
  type: 'text';
  x: number;
  y: number;
  text: string;
  color: string;
}

type Annotation = RectAnnotation | TextAnnotation;

interface AnnotationCanvasProps {
  screenshotBlob: Blob;
  onSave: (blob: Blob) => void;
  onCancel: () => void;
}

export function AnnotationCanvas({ screenshotBlob, onSave, onCancel }: AnnotationCanvasProps) {
  const t = useTranslations('annotationCanvas');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<AnnotationTool>('rect');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [drawing, setDrawing] = useState<{ startX: number; startY: number } | null>(null);
  const [pendingText, setPendingText] = useState<{ x: number; y: number } | null>(null);
  const [textValue, setTextValue] = useState('');
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);

  const COLOR = '#ef4444';

  useEffect(() => {
    const url = URL.createObjectURL(screenshotBlob);
    const img = new Image();
    img.onload = () => {
      setBgImage(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [screenshotBlob]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bgImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = bgImage.naturalWidth;
    canvas.height = bgImage.naturalHeight;

    ctx.drawImage(bgImage, 0, 0);

    for (const ann of annotations) {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = 3;
      if (ann.type === 'rect') {
        ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
      } else {
        ctx.fillStyle = ann.color;
        ctx.font = `bold ${Math.max(16, canvas.width / 50)}px sans-serif`;
        ctx.fillText(ann.text, ann.x, ann.y);
      }
    }
  }, [bgImage, annotations]);

  useEffect(() => { redraw(); }, [redraw]);

  const toCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool === 'text') {
      const { x, y } = toCanvasCoords(e);
      setPendingText({ x, y });
      setTextValue('');
      return;
    }
    const { x, y } = toCanvasCoords(e);
    setDrawing({ startX: x, startY: y });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawing || tool !== 'rect') return;
    const { x, y } = toCanvasCoords(e);
    const w = x - drawing.startX;
    const h = y - drawing.startY;
    if (Math.abs(w) < 5 && Math.abs(h) < 5) { setDrawing(null); return; }
    setAnnotations((prev) => [
      ...prev,
      { type: 'rect', x: drawing.startX, y: drawing.startY, w, h, color: COLOR },
    ]);
    setDrawing(null);
  };

  const commitText = () => {
    if (!pendingText || !textValue.trim()) { setPendingText(null); return; }
    setAnnotations((prev) => [
      ...prev,
      { type: 'text', x: pendingText.x, y: pendingText.y, text: textValue.trim(), color: COLOR },
    ]);
    setPendingText(null);
    setTextValue('');
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => { if (blob) onSave(blob); }, 'image/png', 0.92);
  };

  const undo = () => setAnnotations((prev) => prev.slice(0, -1));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/80">
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-4 py-2 bg-gray-900 text-white text-sm">
        <span className="font-semibold mr-2">{t('title')}</span>
        <button
          type="button"
          onClick={() => setTool('rect')}
          className={`px-3 py-1 rounded ${tool === 'rect' ? 'bg-blue-600' : 'bg-gray-700'}`}
        >
          {t('toolRect')}
        </button>
        <button
          type="button"
          onClick={() => setTool('text')}
          className={`px-3 py-1 rounded ${tool === 'text' ? 'bg-blue-600' : 'bg-gray-700'}`}
        >
          {t('toolText')}
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={annotations.length === 0}
          className="px-3 py-1 rounded bg-gray-700 disabled:opacity-40"
        >
          {t('undo')}
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1 rounded bg-gray-600 hover:bg-gray-500"
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={() => void handleSave()}
          className="px-3 py-1 rounded bg-green-600 hover:bg-green-500 font-semibold"
        >
          {t('save')}
        </button>
      </div>

      {/* Canvas area */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-4">
        <div className="relative">
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-[80vh] border-2 border-gray-600 cursor-crosshair"
            style={{ imageRendering: 'auto' }}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
          />

          {/* Text input overlay */}
          {pendingText && (
            <input
              type="text"
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText();
                if (e.key === 'Escape') { setPendingText(null); setTextValue(''); }
              }}
              onBlur={commitText}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                opacity: 0,
                pointerEvents: 'auto',
                width: '100%',
              }}
              placeholder={t('textInputPlaceholder')}
            />
          )}
        </div>
      </div>

      {pendingText && (
        <div className="text-center py-2 text-sm text-gray-300">
          {t('textInputHint')}
        </div>
      )}
    </div>
  );
}
