'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/hooks/useSession';
import type { SignatureArea } from '@ga10/shared';
import { SignaturePadCanvas } from './SignaturePadCanvas';
import { TypedSignature } from './TypedSignature';

// pdf.js is loaded LAZILY (dynamic import inside the render effect) — never at
// module top. Although this is a Client Component, Next.js still evaluates the
// module during SSR, and pdfjs-dist's display layer runs `new DOMMatrix()` at
// import time, which throws on the server ("DOMMatrix is not defined"). The
// dynamic import runs only in the browser (the effect), avoiding that.
const RENDER_WIDTH = 600;

// The pdf.js worker is served as a static asset from public/pdf-worker/, copied
// out of node_modules by scripts/copy-pdf-worker.mjs (predev/prebuild). We can't
// use `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)` because
// pdfjs-dist is a serverExternalPackage, so the client bundle can't resolve the
// worker subpath (it errors with "ESM packages need to be imported").
const PDF_WORKER_SRC = '/pdf-worker/pdf.worker.min.mjs';
// The signature pad/typed canvas is a fixed 360px wide; keep the right pane at
// least that so it never clips.
const SIGN_PANE_MIN = 360;
// A4 portrait aspect (210×297mm): the document-preview skeleton matches the
// rendered page height so there is no layout shift when the PDF appears.
const A4_SKELETON_HEIGHT = Math.round((RENDER_WIDTH * 297) / 210);

interface InlineSignPanelProps {
  generatedReportId: string;
  signerName?: string;
  /**
   * Prefetched signature field area. The opener already fetches the signature
   * status to decide whether to show this panel, so it passes the `area` it got
   * here. When provided the panel skips its own status fetch and shows the
   * signing UI IMMEDIATELY — the document preview then lazy-loads in the
   * background (no blocking "loading document" step). `null` means "no field".
   * Omit entirely to have the panel fetch the status itself.
   */
  initialArea?: SignatureArea | null;
  onSigned?: (downloadUrl: string) => void;
  onClose?: () => void;
}

type Status = 'init' | 'ready' | 'noField' | 'signed' | 'error';
type Preview = 'loading' | 'ready' | 'error';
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
 * Inline (non-modal) signing panel: shows the signing controls right away and
 * renders the generated PDF's signature page with pdf.js in the background,
 * overlaying the resolved field area. The captured drawn/typed signature is
 * POSTed to the native sign endpoint. The caller supplies any surrounding chrome
 * (dialog/drawer) and an `onClose`.
 */
export function InlineSignPanel({
  generatedReportId,
  signerName,
  initialArea,
  onSigned,
  onClose,
}: InlineSignPanelProps) {
  const t = useTranslations('reports.signature');
  const { user } = useSession();

  const [status, setStatus] = useState<Status>(
    initialArea === undefined ? 'init' : initialArea ? 'ready' : 'noField',
  );
  const [area, setArea] = useState<SignatureArea | null>(initialArea ?? null);
  const [preview, setPreview] = useState<Preview>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rendered, setRendered] = useState<{ width: number; height: number } | null>(null);
  const [tab, setTab] = useState<Tab>('draw');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  // The signer name drives BOTH the typed-signature image and the `signerName`
  // sent to the server (the endpoint requires a non-empty name).
  const [name, setName] = useState(signerName ?? '');
  // 'locked' (default) = name is the logged-in user, read-only; 'open' = editable.
  // Resolved from the signature status endpoint (reports settings). Defaults to
  // 'locked' until known, and on the initialArea fast-path (which skips the GET).
  const [signerNameMode, setSignerNameMode] = useState<'locked' | 'open'>('locked');
  // Signer role / "cargo" — optional, entered here at signing time (it is no longer
  // authored on the canvas element). Stored with the signature and drawn in the PDF.
  const [role, setRole] = useState('');

  const pageCanvasRef = useRef<HTMLCanvasElement>(null);

  // Stable setter so the capture children aren't re-initialized each render.
  const handleImageChange = useCallback((dataUrl: string) => setImageDataUrl(dataUrl), []);

  // The signer is always the logged-in user: the name field is auto-filled from
  // the session and shown read-only (you sign as yourself). Falls back to
  // username/email if the profile has no first/last name so signing still works.
  const sessionName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.username || user.email
    : '';
  // Prefill the session name as the default. In 'open' mode this is only a
  // starting value the user can override; in 'locked' mode it is the final value.
  useEffect(() => {
    if (sessionName) setName(sessionName);
  }, [sessionName]);

  // Resolve the field area + signed state — ONLY when the opener didn't already
  // hand us the area (initialArea === undefined). When it did, status starts
  // 'ready' and we skip the round-trip entirely.
  useEffect(() => {
    if (initialArea !== undefined) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/reports/signature/${generatedReportId}`);
        if (!res.ok) throw new Error(`status ${res.status}`);
        const s = (await res.json()) as {
          area: SignatureArea | null;
          signed?: boolean;
          signerNameMode?: 'locked' | 'open';
        };
        if (cancelled) return;
        if (s.signerNameMode) setSignerNameMode(s.signerNameMode);
        if (s.signed) return setStatus('signed');
        if (!s.area) return setStatus('noField');
        setArea(s.area);
        setStatus('ready');
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [generatedReportId, initialArea]);

  // Lazy-load + render the signature page for the preview, once the signing UI is
  // up (status 'ready' → the canvas is mounted, so pdf.js has a render target).
  // This runs in the background; the user can already start signing.
  useEffect(() => {
    if (status !== 'ready' || !area) return;
    let cancelled = false;
    void (async () => {
      setPreview('loading');
      try {
        // Fetch the PDF bytes AND load pdf.js in PARALLEL — they're independent,
        // so the (sizeable) library + worker bundle downloads while the PDF
        // streams, instead of starting only after the PDF has fully arrived
        // (removes a fetch→import waterfall, ~100-500ms). The download route
        // streams the bytes directly (attachment), no presigned-URL round-trip.
        // pdf.js is imported lazily/browser-only (see note at top — avoids the
        // SSR DOMMatrix crash).
        const [buf, pdfjsLib] = await Promise.all([
          fetch(`/api/reports/download/${generatedReportId}`).then((r) => {
            if (!r.ok) throw new Error(`pdf ${r.status}`);
            return r.arrayBuffer();
          }),
          import('pdfjs-dist'),
        ]);
        if (cancelled) return;
        pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;

        const doc = await pdfjsLib.getDocument({ data: buf }).promise;
        const pageNum = Math.min(Math.max(area.page, 1), doc.numPages);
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
        setPreview('ready');
      } catch {
        if (!cancelled) setPreview('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, area, generatedReportId]);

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
          signerRole: role.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(`sign ${res.status}`);
      const { downloadUrl: url } = (await res.json()) as { downloadUrl: string };
      setDownloadUrl(url);
      setStatus('signed');
      onSigned?.(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const ready = status === 'ready';
  const signDisabled = !imageDataUrl || !name.trim() || submitting;

  return (
    <div
      className="flex flex-col font-sans text-[var(--color-fg)]"
      style={{ width: ready ? RENDER_WIDTH + SIGN_PANE_MIN + 56 : undefined, maxWidth: '100%' }}
    >
      {/* Header */}
      <div className="mb-5 flex items-center justify-between border-b border-[var(--color-border)] pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/40 text-[var(--color-primary)] ring-1 ring-blue-100">
            <i className="pi pi-pencil text-base" />
          </span>
          <h2 className="m-0 text-[17px] font-semibold tracking-tight text-[var(--color-fg)]">{t('title')}</h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--color-faint)] transition hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)]"
          >
            <i className="pi pi-times text-sm" />
          </button>
        )}
      </div>

      {/* Brief resolving state (only when the opener didn't prefetch the area) */}
      {status === 'init' && (
        <div className="flex items-center justify-center gap-2 py-10 text-[var(--color-faint)]">
          <i className="pi pi-spin pi-spinner text-xl text-blue-400" />
        </div>
      )}

      {/* No field */}
      {status === 'noField' && (
        <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-[var(--color-muted)]">
          <i className="pi pi-info-circle text-3xl text-[var(--color-faint)]" />
          <p className="m-0 text-sm">{t('noField')}</p>
        </div>
      )}

      {/* Error */}
      {status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--color-danger)] bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          <i className="pi pi-exclamation-triangle mt-0.5" />
          <span>
            {t('error')}
            {errorMsg ? ` (${errorMsg})` : ''}
          </span>
        </div>
      )}

      {/* Signed success */}
      {status === 'signed' && (
        <div className="flex flex-col items-center justify-center gap-4 py-16">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40 text-[var(--color-success)] ring-8 ring-green-50">
            <i className="pi pi-check text-2xl" />
          </span>
          <p className="m-0 text-base font-semibold text-[var(--color-fg)]">{t('signed')}</p>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 hover:shadow"
            >
              <i className="pi pi-download" />
              {t('download')}
            </a>
          )}
        </div>
      )}

      {/* Two-pane signing layout: document preview (left, larger) + signature
          controls (right). The controls are usable immediately; the document
          preview lazy-loads (spinner in its own pane). The overlay box and the
          embedded signature share the same `area` fractions, so the box frames
          exactly where the signature lands. */}
      {ready && (
        <div className="flex flex-wrap items-start gap-6">
          {/* Document */}
          <div
            className="relative shrink-0 overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm"
            style={{ width: rendered?.width ?? RENDER_WIDTH }}
          >
            <canvas
              ref={pageCanvasRef}
              className="block w-full"
              style={{ display: preview === 'ready' ? 'block' : 'none' }}
            />
            {preview === 'loading' && (
              // A4-shaped sheet skeleton: shimmering content lines + a hinted
              // signature box, until the real page renders.
              <div className="animate-pulse" style={{ height: A4_SKELETON_HEIGHT }}>
                <div className="flex h-full flex-col gap-4 p-10">
                  <div className="h-6 w-1/2 rounded bg-[var(--color-muted-bg)]" />
                  <div className="h-3 w-1/3 rounded bg-[var(--color-surface-raised)]" />
                  <div className="my-1 h-px w-full bg-[var(--color-muted-bg)]" />
                  <div className="flex flex-col gap-2.5">
                    <div className="h-3 w-full rounded bg-[var(--color-surface-raised)]" />
                    <div className="h-3 w-11/12 rounded bg-[var(--color-surface-raised)]" />
                    <div className="h-3 w-4/5 rounded bg-[var(--color-surface-raised)]" />
                  </div>
                  <div className="mt-3 h-40 w-full rounded-lg bg-[var(--color-surface-raised)]" />
                  <div className="flex flex-col gap-2.5">
                    <div className="h-3 w-full rounded bg-[var(--color-surface-raised)]" />
                    <div className="h-3 w-10/12 rounded bg-[var(--color-surface-raised)]" />
                    <div className="h-3 w-9/12 rounded bg-[var(--color-surface-raised)]" />
                  </div>
                  <div className="mt-auto flex justify-end">
                    <div className="h-16 w-44 rounded-lg border-2 border-dashed border-[var(--color-border)] bg-gray-50/60" />
                  </div>
                </div>
              </div>
            )}
            {preview === 'error' && (
              <div
                className="flex w-full items-center justify-center"
                style={{ height: A4_SKELETON_HEIGHT }}
              >
                <span className="flex flex-col items-center gap-2 text-sm text-[var(--color-danger)]">
                  <i className="pi pi-exclamation-triangle text-2xl" />
                  {t('error')}
                </span>
              </div>
            )}
            {area && rendered && preview === 'ready' && (
              <div
                aria-hidden
                className="pointer-events-none absolute rounded-md border-2 border-dashed border-blue-500 bg-blue-500/10"
                style={{
                  left: area.x * rendered.width,
                  top: area.y * rendered.height,
                  width: area.w * rendered.width,
                  height: area.h * rendered.height,
                }}
              >
                <span className="absolute -top-2.5 left-2 inline-flex items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-white shadow">
                  <i className="pi pi-pencil text-[9px]" />
                </span>
              </div>
            )}
          </div>

          {/* Signature controls */}
          <div
            className="flex flex-col gap-4"
            style={{ flex: `1 1 ${SIGN_PANE_MIN}px`, minWidth: SIGN_PANE_MIN, maxWidth: 460 }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-muted)]">{t('signerNameLabel')}</span>
              <div className="relative">
                {signerNameMode === 'open' ? (
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={200}
                    placeholder={t('typedPlaceholder')}
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-blue-500 placeholder:text-[var(--color-faint)]"
                  />
                ) : (
                  <>
                    <input
                      value={name}
                      readOnly
                      disabled
                      placeholder={t('typedPlaceholder')}
                      className="w-full cursor-not-allowed rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 pr-9 text-sm text-[var(--color-muted)] outline-none placeholder:text-[var(--color-faint)]"
                    />
                    <i className="pi pi-lock pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-faint)]" />
                  </>
                )}
              </div>
            </label>

            {/* Signer role / cargo — optional, entered at signing time. */}
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-muted)]">{t('signerRoleLabel')}</span>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                maxLength={120}
                placeholder={t('signerRolePlaceholder')}
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-blue-500 placeholder:text-[var(--color-faint)]"
              />
            </label>

            {/* Segmented tab switch */}
            <div role="tablist" className="flex gap-1 rounded-lg bg-[var(--color-surface-raised)] p-1">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'draw'}
                onClick={() => {
                  setTab('draw');
                  setImageDataUrl('');
                }}
                className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
                  tab === 'draw'
                    ? 'bg-[var(--color-surface)] text-[var(--color-fg)] shadow-sm'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                }`}
              >
                <i className="pi pi-pencil mr-1.5 text-xs" />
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
                className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
                  tab === 'type'
                    ? 'bg-[var(--color-surface)] text-[var(--color-fg)] shadow-sm'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                }`}
              >
                <i className="pi pi-bars mr-1.5 text-xs" />
                {t('tabType')}
              </button>
            </div>

            {tab === 'draw' ? (
              <SignaturePadCanvas onChange={handleImageChange} />
            ) : (
              <TypedSignature name={name} onChange={handleImageChange} />
            )}

            {errorMsg && (
              <p role="alert" className="m-0 flex items-center gap-1.5 text-xs text-[var(--color-danger)]">
                <i className="pi pi-exclamation-circle" />
                {t('error')}
              </p>
            )}

            <button
              type="button"
              onClick={handleSign}
              disabled={signDisabled}
              className={`mt-1 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition ${
                signDisabled
                  ? 'cursor-not-allowed bg-gray-300'
                  : 'bg-blue-600 hover:bg-blue-700 hover:shadow'
              }`}
            >
              {submitting ? (
                <>
                  <i className="pi pi-spin pi-spinner" />
                  {t('signing')}
                </>
              ) : (
                <>
                  <i className="pi pi-check" />
                  {t('sign')}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
