'use client';

// Custom Report Runner — lets users run a published canvas-based report that
// uses a custom:* queryKey.  The report definition is fetched via TanStack Query;
// the preview is rendered by GET /api/reports/definitions/[id]/preview and shown
// inside an iframe.  If the underlying CustomQueryDefinition has filters the user
// may enter parameter values before running; if there are no filters the report
// runs immediately.
//
// Linked from:
//   • GalleryCard "Run" button  (/reports?runId=<definitionId>)
//   • "Custom Reports" tab in /reports page

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { ProgressBar } from 'primereact/progressbar';
import { Message } from 'primereact/message';
import { getDefinition, type ReportDefinition } from '@/lib/api/report-definition';
import { useQueryDefinition } from '@/components/report-designer/datasource/useQueryBuilder';
import type { QueryFilter } from '@ga10/shared';

// ─── Types ───────────────────────────────────────────────────────────────────

type RunPhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; html: string }
  | { kind: 'error'; message: string };

interface CustomReportRunnerProps {
  /** The published report_definition id to run. */
  definitionId: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function readCsrf(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Capitalise the first letter of a filter field name for display. */
function humanLabel(field: string): string {
  const last = field.split('.').pop() ?? field;
  return last.charAt(0).toUpperCase() + last.slice(1).replace(/([A-Z])/g, ' $1');
}

// ─── Param form (when query has filters) ─────────────────────────────────────

function FilterForm({
  filters,
  values,
  onChange,
}: {
  filters: QueryFilter[];
  values: Record<string, string>;
  onChange: (k: string, v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {filters.map((f) => (
        <label key={f.field} className="flex flex-col gap-1 text-[14px]">
          <span className="font-medium text-[var(--color-fg)]">
            {humanLabel(f.field)}
          </span>
          <InputText
            value={values[f.field] ?? String(f.value ?? '')}
            onChange={(e) => onChange(f.field, e.target.value)}
            placeholder={String(f.value ?? '')}
            className="w-full max-w-xs"
            size="small"
          />
          <span className="text-[11px] text-[var(--color-muted)]">
            {f.field} — {f.operator}
          </span>
        </label>
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function CustomReportRunner({ definitionId }: CustomReportRunnerProps) {
  // Fetch the report definition (canvas + metadata)
  const defQuery = useQuery({
    queryKey: ['report-definition', definitionId],
    queryFn: () => getDefinition(definitionId),
    enabled: !!definitionId,
  });

  const definition = defQuery.data;

  // Extract the custom query id from queryKey ("custom:<id>")
  const customQueryId = definition?.queryKey?.startsWith('custom:')
    ? definition.queryKey.slice('custom:'.length)
    : null;

  // Fetch the underlying custom query definition to get its filters
  const customQuery = useQueryDefinition(customQueryId);

  const filters = customQuery.data?.filters ?? [];
  const hasFilters = filters.length > 0;

  // Parameter values state (pre-filled with filter defaults)
  const [paramValues, setParamValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (filters.length === 0) return;
    setParamValues(
      Object.fromEntries(filters.map((f) => [f.field, String(f.value ?? '')])),
    );
  }, [filters.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const [phase, setPhase] = useState<RunPhase>({ kind: 'idle' });
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Revoke previous blob URL when a new run starts or component unmounts
  const revokePrev = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  useEffect(() => revokePrev, [revokePrev]);

  async function run() {
    if (!definition) return;
    setPhase({ kind: 'loading' });
    revokePrev();

    try {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(paramValues)) {
        sp.set(`params[${k}]`, v);
      }
      const qs = sp.toString();
      const res = await fetch(
        `/api/reports/definitions/${encodeURIComponent(definition.id)}/preview${qs ? `?${qs}` : ''}`,
        {
          method: 'GET',
          credentials: 'include',
        },
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: { code?: string } })?.error?.code ?? `HTTP ${res.status}`,
        );
      }

      const html = await res.text();
      setPhase({ kind: 'done', html });
    } catch (e) {
      setPhase({ kind: 'error', message: (e as Error).message });
    }
  }

  // Auto-run when there are no filters
  const alreadyAutoRan = useRef(false);
  useEffect(() => {
    if (
      !alreadyAutoRan.current &&
      !hasFilters &&
      definition &&
      customQuery.isSuccess
    ) {
      alreadyAutoRan.current = true;
      void run();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFilters, definition?.id, customQuery.isSuccess]);

  // Blob URL for the iframe
  const blobUrl =
    phase.kind === 'done'
      ? (() => {
          revokePrev();
          const url = URL.createObjectURL(
            new Blob([phase.html], { type: 'text/html' }),
          );
          blobUrlRef.current = url;
          return url;
        })()
      : null;

  // ── Loading / error states ──────────────────────────────────────────────────

  if (defQuery.isPending || customQuery.isPending) {
    return (
      <div className="flex flex-col gap-3 py-8">
        <ProgressBar mode="indeterminate" style={{ height: 4 }} />
        <p className="m-0 text-center text-[13px] text-[var(--color-muted)]">
          Loading report…
        </p>
      </div>
    );
  }

  if (defQuery.isError || !definition) {
    return (
      <Message
        severity="error"
        text="Could not load this report definition."
        className="w-full"
      />
    );
  }

  if (definition.status !== 'published') {
    return (
      <Message
        severity="warn"
        text="This report is not published yet. Publish it in the designer to run it here."
        className="w-full"
      />
    );
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const modelBadge =
    definition.tags.length > 0
      ? definition.tags
          .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
          .join(' + ')
      : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[18px] font-semibold text-[var(--color-fg)]">
            {definition.name}
          </h2>
          {definition.description && (
            <p className="m-0 mt-1 text-[13px] text-[var(--color-muted)]">
              {definition.description}
            </p>
          )}
          {modelBadge && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_10%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-primary)]">
              <i className="pi pi-database text-[9px]" aria-hidden />
              {modelBadge}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/reports-builder/${definition.id}`}>
            <Button
              type="button"
              icon="pi pi-pencil"
              label="Open Designer"
              size="small"
              outlined
            />
          </Link>
        </div>
      </div>

      {/* Parameter form — shown only when query has filters */}
      {hasFilters && (
        <div className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
          <h3 className="mb-3 mt-0 text-[14px] font-semibold text-[var(--color-fg)]">
            Parameters
          </h3>
          <FilterForm
            filters={filters}
            values={paramValues}
            onChange={(k, v) => setParamValues((p) => ({ ...p, [k]: v }))}
          />
        </div>
      )}

      {/* Run button */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          label={phase.kind === 'loading' ? 'Running…' : 'Run report'}
          icon={phase.kind === 'loading' ? 'pi pi-spin pi-spinner' : 'pi pi-play'}
          onClick={() => void run()}
          disabled={phase.kind === 'loading'}
        />
        {blobUrl && (
          <Button
            type="button"
            label="Print / PDF"
            icon="pi pi-print"
            outlined
            onClick={() => iframeRef.current?.contentWindow?.print()}
          />
        )}
      </div>

      {/* Status feedback */}
      {phase.kind === 'loading' && (
        <ProgressBar mode="indeterminate" style={{ height: 3 }} />
      )}
      {phase.kind === 'error' && (
        <Message
          severity="error"
          text={`Report failed: ${phase.message}`}
          className="w-full"
        />
      )}

      {/* Preview iframe */}
      {blobUrl && (
        <iframe
          ref={iframeRef}
          src={blobUrl}
          title={`Preview: ${definition.name}`}
          className="w-full rounded-[var(--radius)] border border-[var(--color-border)]"
          style={{ minHeight: 600 }}
        />
      )}
    </div>
  );
}
