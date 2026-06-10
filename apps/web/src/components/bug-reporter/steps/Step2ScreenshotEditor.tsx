'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { SelectButton } from 'primereact/selectbutton';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';

type Tool = 'rect' | 'text' | 'arrow';

interface Annotation {
  id: string;
  type: Tool;
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
}

interface Step2ScreenshotEditorProps {
  source: Blob;
  onSave: (blob: Blob) => void;
  onRetake: () => void;
  onSkip: () => void;
}

const STROKE_COLOR = '#E53E3E';
const FILL_COLOR = 'rgba(229, 62, 62, 0.1)';

export function Step2ScreenshotEditor({ source, onSave, onRetake, onSkip }: Step2ScreenshotEditorProps) {
  const t = useTranslations('bugReporter');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [tool, setTool] = useState<Tool>('rect');
  const [drawing, setDrawing] = useState<Annotation | null>(null);
  const [textPrompt, setTextPrompt] = useState<{ x: number; y: number } | null>(null);
  const [textValue, setTextValue] = useState('');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(source);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const rect = img.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = STROKE_COLOR;
    ctx.fillStyle = FILL_COLOR;
    ctx.lineWidth = 2;
    ctx.font = '14px sans-serif';
    const all = drawing ? [...annotations, drawing] : annotations;
    for (const a of all) {
      if (a.type === 'rect' && a.w !== undefined && a.h !== undefined) {
        ctx.fillRect(a.x, a.y, a.w, a.h);
        ctx.strokeRect(a.x, a.y, a.w, a.h);
      } else if (a.type === 'arrow' && a.w !== undefined && a.h !== undefined) {
        const x2 = a.x + a.w;
        const y2 = a.y + a.h;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const angle = Math.atan2(a.h, a.w);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - 10 * Math.cos(angle - Math.PI / 6), y2 - 10 * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - 10 * Math.cos(angle + Math.PI / 6), y2 - 10 * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fillStyle = STROKE_COLOR;
        ctx.fill();
        ctx.fillStyle = FILL_COLOR;
      } else if (a.type === 'text' && a.text) {
        ctx.fillStyle = STROKE_COLOR;
        ctx.fillText(a.text, a.x, a.y);
        ctx.fillStyle = FILL_COLOR;
      }
    }
  }, [annotations, drawing]);

  useEffect(() => {
    render();
  }, [render]);

  const pendingTextPosRef = useRef<{ x: number; y: number } | null>(null);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (tool === 'text') {
      // Defer dialog open to pointerup so the click cycle (down → up → click)
      // completes on the canvas before PrimeReact's mask listener mounts.
      pendingTextPosRef.current = { x, y };
      return;
    }
    setDrawing({ id: crypto.randomUUID(), type: tool, x, y, w: 0, h: 0 });
  }, [tool]);

  const confirmTextAnnotation = useCallback(() => {
    if (!textPrompt) return;
    const trimmed = textValue.trim();
    if (trimmed) {
      setAnnotations((arr) => [
        ...arr,
        { id: crypto.randomUUID(), type: 'text', x: textPrompt.x, y: textPrompt.y, text: trimmed },
      ]);
    }
    setTextPrompt(null);
    setTextValue('');
  }, [textPrompt, textValue]);

  const cancelTextAnnotation = useCallback(() => {
    setTextPrompt(null);
    setTextValue('');
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setDrawing({ ...drawing, w: x - drawing.x, h: y - drawing.y });
  }, [drawing]);

  const onPointerUp = useCallback(() => {
    if (drawing) {
      setAnnotations((arr) => [...arr, drawing]);
      setDrawing(null);
      return;
    }
    if (pendingTextPosRef.current) {
      const pos = pendingTextPosRef.current;
      pendingTextPosRef.current = null;
      setTextValue('');
      setTextPrompt(pos);
    }
  }, [drawing]);

  const undo = useCallback(() => {
    setAnnotations((arr) => arr.slice(0, -1));
  }, []);

  const clearAll = useCallback(() => {
    setAnnotations([]);
  }, []);

  const save = useCallback(async () => {
    const img = imgRef.current;
    const annotationsCanvas = canvasRef.current;
    if (!img || !annotationsCanvas) return;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = img.naturalWidth;
    exportCanvas.height = img.naturalHeight;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, exportCanvas.width, exportCanvas.height);
    const scaleX = img.naturalWidth / annotationsCanvas.width;
    const scaleY = img.naturalHeight / annotationsCanvas.height;
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(annotationsCanvas, 0, 0);
    exportCanvas.toBlob((b) => {
      if (b) onSave(b);
    }, 'image/png', 0.9);
  }, [onSave]);

  const toolOptions = [
    { label: t('annotationRectangle'), value: 'rect' as const, icon: 'pi pi-stop' },
    { label: t('annotationText'), value: 'text' as const, icon: 'pi pi-pencil' },
    { label: t('annotationArrow'), value: 'arrow' as const, icon: 'pi pi-arrow-right' },
  ];

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t('screenshotEditorTitle')}</h3>

      <div className="flex flex-wrap items-center gap-2">
        <SelectButton
          value={tool}
          onChange={(e) => e.value && setTool(e.value)}
          options={toolOptions}
          itemTemplate={(o) => (
            <span className="flex items-center gap-1">
              <i className={o.icon} aria-hidden />
              <span>{o.label}</span>
            </span>
          )}
          allowEmpty={false}
        />
        <Button icon="pi pi-undo" label={t('undo')} severity="secondary" size="small" onClick={undo} type="button" />
        <Button icon="pi pi-trash" label={t('clearAll')} severity="secondary" size="small" onClick={clearAll} type="button" />
      </div>

      {imageUrl && (
        <div className="relative inline-block" style={{ maxHeight: '60vh', overflow: 'auto' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={imageUrl}
            alt="screenshot"
            onLoad={render}
            className="block max-w-full"
          />
          <canvas
            ref={canvasRef}
            className="absolute top-0 left-0 cursor-crosshair"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2 justify-end">
        <Button label={t('retake')} icon="pi pi-refresh" size="small" severity="secondary" onClick={onRetake} type="button" />
        <Button label={t('skipScreenshot')} icon="pi pi-times" size="small" severity="secondary" onClick={onSkip} type="button" />
        <Button label={t('saveAndContinue')} icon="pi pi-check" size="small" onClick={save} type="button" />
      </div>

      <AppDialog
        visible={textPrompt !== null}
        onHide={cancelTextAnnotation}
        header={t('annotationTextDialogHeader')}
        modal
        onShow={() => textInputRef.current?.focus()}
        className="bug-reporter-panel"
        style={{ width: 'min(420px, 90vw)' }}
        footer={
          <div className="flex gap-2 justify-end">
            <Button
              label={t('cancel')}
              icon="pi pi-times"
              size="small"
              severity="secondary"
              onClick={cancelTextAnnotation}
              type="button"
            />
            <Button
              label={t('add')}
              icon="pi pi-check"
              size="small"
              onClick={confirmTextAnnotation}
              disabled={textValue.trim().length === 0}
              type="button"
            />
          </div>
        }
      >
        <InputText
          ref={textInputRef}
          value={textValue}
          onChange={(e) => setTextValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && textValue.trim().length > 0) {
              e.preventDefault();
              confirmTextAnnotation();
            }
          }}
          placeholder={t('annotationTextPlaceholder')}
          className="w-full"
          maxLength={120}
          autoFocus
        />
      </AppDialog>
    </div>
  );
}
