'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import * as pdfjsLib from 'pdfjs-dist';
import type { SignatureArea } from '@ga10/shared';
import { SignaturePadCanvas } from './SignaturePadCanvas';
import { TypedSignature } from './TypedSignature';

// pdf.js v6 ships an ESM worker at build/pdf.worker.min.mjs.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const RENDER_WIDTH = 520;

interface InlineSignPanelProps {
  generatedReportId: string;
  signerName?: string;
  onSigned?: (downloadUrl: string) => void;
  onClose?: () => void;
}

type Phase = 'loading' | 'ready' | 'noField' | 'signed' | 'error';
type Tab = 'draw' | 'type';

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('ga10_csrf='))
    ?.split('=')[1];
  return match ? decodeURIComponent(match) : '';
}

/**
 * Inline (non-modal) signing panel: renders the generated PDF's signature page
 * with pdf.js, overlays the resolved field area, and captures a drawn/typed
 * signature that is POSTed to the native sign endpoint. The caller supplies any
 * surrounding chrome (dialog/drawer) and an `onClose`.
 */
export function InlineSignPanel({
  generatedReportId,
  signerName,
  onSigned,
  onClose,
}: InlineSignPanelProps) {
  const t = useTranslations('reports.signature');

  const [phase, setPhase] = useState<Phase>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [area, setArea] = useState<SignatureArea | null>(null);
  const [rendered, setRendered] = useState<{ width: number; height: number } | null>(null);
  const [tab, setTab] = useState<Tab>('draw');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  // The signer name drives BOTH the typed-signature image and the `signerName`
  // sent to the server (the endpoint requires a non-empty name).
  const [name, setName] = useState(signerName ?? '');

  const pageCanvasRef = useRef<HTMLCanvasElement>(null);

  // Stable setters so the capture children aren't re-initialized each render.
  const handleImageChange = useCallback((dataUrl: string) => setImageDataUrl(dataUrl), []);

  // Load status + the unsigned PDF, then render the signature page.
  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setPhase('loading');
      setErrorMsg(null);

      // 1) Status → field area.
      const statusRes = await fetch(`/api/reports/signature/${generatedReportId}`);
      if (!statusRes.ok) throw new Error(`status ${statusRes.status}`);
      const status = (await statusRes.json()) as { area: SignatureArea | null; signed?: boolean };
      if (cancelled) return;

      if (status.signed) {
        setPhase('signed');
        return;
      }
      if (!status.area) {
        setPhase('noField');
        return;
      }
      setArea(status.area);

      // 2) Presigned URL for the (currently unsigned) PDF, then fetch the bytes.
      const dlRes = await fetch(`/api/reports/download/${generatedReportId}`);
      if (!dlRes.ok) throw new Error(`download ${dlRes.status}`);
      const { downloadUrl: url } = (await dlRes.json()) as { downloadUrl: string };
      const pdfRes = await fetch(url);
      if (!pdfRes.ok) throw new Error(`pdf ${pdfRes.status}`);
      const buf = await pdfRes.arrayBuffer();
      if (cancelled) return;

      // 3) Render the field's page.
      const doc = await pdfjsLib.getDocument({ data: buf }).promise;
      const pageNum = Math.min(Math.max(status.area.page, 1), doc.numPages);
      const page = await doc.getPage(pageNum);
      if (cancelled) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const scale = RENDER_WIDTH / baseViewport.width;
      const viewport = page.getViewport({ scale });

      const canvas = pageCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas_context');
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      if (cancelled) return;

      setRendered({ width: viewport.width, height: viewport.height });
      setPhase('ready');
    }

    load().catch((err: unknown) => {
      if (cancelled) return;
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setPhase('error');
    });

    return () => {
      cancelled = true;
    };
  }, [generatedReportId]);

  async function handleSign(): Promise<void> {
    if (!area || !imageDataUrl || !name.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const csrf = readCsrf();
      const res = await fetch(`/api/reports/signature/${generatedReportId}/sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify({
          imageDataUrl,
          area,
          mode: tab === 'draw' ? 'draw' : 'type',
          signerName: name.trim(),
        }),
      });
      if (!res.ok) throw new Error(`sign ${res.status}`);
      const { downloadUrl: url } = (await res.json()) as { downloadUrl: string };
      setDownloadUrl(url);
      setPhase('signed');
      onSigned?.(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: RENDER_WIDTH + 32 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{t('title')}</h2>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="close" style={{ fontSize: 14 }}>
            ✕
          </button>
        )}
      </header>

      {phase === 'loading' && <p>{t('loading')}</p>}
      {phase === 'noField' && <p>{t('noField')}</p>}

      {phase === 'error' && (
        <p role="alert" style={{ color: 'var(--color-danger, #b91c1c)' }}>
          {t('error')}
          {errorMsg ? ` (${errorMsg})` : ''}
        </p>
      )}

      {phase === 'signed' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontWeight: 600 }}>{t('signed')}</p>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download
              style={{
                display: 'inline-block',
                padding: '8px 14px',
                background: 'var(--color-primary, #2563eb)',
                color: '#fff',
                borderRadius: 6,
                textDecoration: 'none',
                alignSelf: 'flex-start',
              }}
            >
              {t('download')}
            </a>
          )}
        </div>
      )}

      {/* The page canvas + overlay stay mounted while ready so the render target
          exists; hidden in other phases. */}
      <div
        style={{
          position: 'relative',
          width: rendered?.width,
          display: phase === 'ready' ? 'block' : 'none',
          border: '1px solid var(--color-border, #d1d5db)',
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        <canvas ref={pageCanvasRef} style={{ display: 'block', width: '100%' }} />
        {area && rendered && (
          <div
            aria-hidden
            style={{
              position: 'absolute',
              left: area.x * rendered.width,
              top: area.y * rendered.height,
              width: area.w * rendered.width,
              height: area.h * rendered.height,
              border: '2px dashed var(--color-primary, #2563eb)',
              background: 'rgba(37, 99, 235, 0.08)',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>

      {phase === 'ready' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
            <span>{t('signerNameLabel')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('typedPlaceholder')}
              style={{ fontSize: 13, padding: '4px 8px', border: '1px solid var(--color-border)', borderRadius: 6 }}
            />
          </label>

          <div role="tablist" style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'draw'}
              onClick={() => {
                setTab('draw');
                setImageDataUrl('');
              }}
              style={{ fontWeight: tab === 'draw' ? 600 : 400 }}
            >
              {t('tabDraw')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'type'}
              onClick={() => {
                setTab('type');
                setImageDataUrl('');
              }}
              style={{ fontWeight: tab === 'type' ? 600 : 400 }}
            >
              {t('tabType')}
            </button>
          </div>

          {tab === 'draw' ? (
            <SignaturePadCanvas onChange={handleImageChange} />
          ) : (
            <TypedSignature name={name} onChange={handleImageChange} />
          )}

          {errorMsg && (
            <p role="alert" style={{ color: 'var(--color-danger, #b91c1c)', fontSize: 13 }}>
              {t('error')}
            </p>
          )}

          {(() => {
            const disabled = !imageDataUrl || !name.trim() || submitting;
            return (
              <button
                type="button"
                onClick={handleSign}
                disabled={disabled}
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 16px',
                  background: disabled ? 'var(--color-border, #d1d5db)' : 'var(--color-primary, #2563eb)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                {submitting ? t('signing') : t('sign')}
              </button>
            );
          })()}
        </div>
      )}
    </div>
  );
}
