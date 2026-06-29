'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { applyCalcColumns, evaluateConditional, type CanvasState, type Datasource, type ParameterDef } from '@ga10/shared';
import { ElementRenderer } from '../elements/ElementRenderer';
import { boundRow } from '../elements/binding';
import { ParamControl } from '../../subscription/controls/ParamControl';
import { getCsrfToken } from '@/lib/api/client';

const PT_TO_PX = 1.333;

const PAGE_SIZES_PT: Record<string, [number, number]> = {
  A4: [595, 842], A3: [842, 1191], A5: [420, 595], Letter: [612, 792], Legal: [612, 1008],
};

// AI-generated layouts (wiz-5) reference the first datasource by the `__ds__`
// placeholder, resolved to a real id by the server (resolveTemplateData) and the
// designer. The preview must resolve it too, or none of those elements bind.
const FIRST_DS_ALIAS = '__ds__';

function resolveDsConfig(rawId: string, dsMap: Map<string, Datasource>, datasources: Datasource[]): Datasource | undefined {
  return dsMap.get(rawId) ?? (rawId === FIRST_DS_ALIAS ? datasources[0] : undefined);
}

// Make resolved rows reachable under the `__ds__` alias, mirroring the server's
// resolveTemplateData so elements that still carry the placeholder bind too.
function withFirstDsAlias(data: Record<string, unknown[]>, datasources: Datasource[]): Record<string, unknown[]> {
  const first = datasources[0];
  if (first && data[first.id] && !(FIRST_DS_ALIAS in data)) {
    return { ...data, [FIRST_DS_ALIAS]: data[first.id]! };
  }
  return data;
}

// ─── Mock data (brief §18: datos de ejemplo configurados en el datasource) ────

// Takes the (deduped) datasource ids referenced by the page, NOT the elements,
// so the (potentially expensive) mock build only re-runs when the referenced
// datasource set or the datasources change — not on every element move/edit.
function buildMockData(dsIds: string[], datasources: Datasource[]): Record<string, unknown[]> {
  const data: Record<string, unknown[]> = {};
  const dsMap = new Map(datasources.map((d) => [d.id, d]));

  for (const dsId of dsIds) {
    const ds = resolveDsConfig(dsId, dsMap, datasources);
    if (!ds || ds.id in data) continue;

    if (ds.type === 'static') {
      const rows = Array.isArray(ds.data) ? ds.data as Record<string, unknown>[] : (ds.data ? [ds.data as Record<string, unknown>] : []);
      data[ds.id] = applyCalcColumns(rows, ds.columns);
    } else if (ds.sampleData !== undefined) {
      const rows = Array.isArray(ds.sampleData) ? ds.sampleData as Record<string, unknown>[] : [ds.sampleData as Record<string, unknown>];
      data[ds.id] = applyCalcColumns(rows, ds.columns);
    }
  }

  return withFirstDsAlias(data, datasources);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function collectDatasourcesByType(
  dsIds: string[],
  datasources: Datasource[],
): { paramDatasources: Datasource[]; prismaQueryDatasources: Datasource[]; externalDatasources: Datasource[] } {
  const dsMap = new Map(datasources.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const paramDatasources: Datasource[] = [];
  const prismaQueryDatasources: Datasource[] = [];
  const externalDatasources: Datasource[] = [];
  for (const rawId of dsIds) {
    const ds = resolveDsConfig(rawId, dsMap, datasources);
    if (!ds || seen.has(ds.id)) continue;
    seen.add(ds.id);
    // Datasources that need user-entered params get an input section. Internal
    // queries always do (their params come from the whitelist); a prisma-query
    // only when it declares params (its {{where}} tokens) — otherwise it just
    // loads on "Actualizar" with no prompt. Without this, a prisma-query with a
    // required param ran with an empty value and the query failed.
    if (ds.type === 'internal') paramDatasources.push(ds);
    else if (ds.type === 'prisma-query') {
      if ((ds.params?.length ?? 0) > 0) paramDatasources.push(ds);
      else prismaQueryDatasources.push(ds);
    } else if (ds.type === 'rest-api' || ds.type === 'graphql') externalDatasources.push(ds);
  }
  return { paramDatasources, prismaQueryDatasources, externalDatasources };
}

// ─── Per-datasource param inputs ──────────────────────────────────────────────

interface DsParamState {
  [dsId: string]: Record<string, string>;
}

function DatasourceParamSection({
  ds,
  values,
  onChange,
  queryParamsByKey,
}: {
  ds: Datasource;
  values: Record<string, string>;
  onChange: (dsId: string, params: Record<string, string>) => void;
  // Whitelisted-query params keyed by queryKey (from /api/reports/queries) — the
  // source of truth for an internal datasource whose own `params` are empty.
  queryParamsByKey: Record<string, ParameterDef[]>;
}) {
  const [open, setOpen] = useState(true);
  const label = ds.name ?? ds.queryKey ?? ds.id;
  // Effective defs: explicit datasource params, else the internal query's declared
  // params — so the preview prompts with the same friendly controls (entity/enum)
  // as the generate dialog instead of raw key/value boxes.
  const paramDefs: ParameterDef[] =
    (ds.params?.length ? ds.params : undefined) ??
    (ds.type === 'internal' && ds.queryKey ? queryParamsByKey[ds.queryKey] ?? [] : []);

  return (
    <div style={{ marginBottom: 6, border: '1px solid var(--color-border)', borderRadius: 4 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 4, padding: '3px 6px', background: 'var(--color-surface)', border: 'none', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: 'var(--color-text-secondary)' }}
      >
        <i className={`pi ${open ? 'pi-chevron-down' : 'pi-chevron-right'}`} style={{ fontSize: 9 }} />
        {label}
      </button>

      {open && (
        <div style={{ padding: '4px 6px' }}>
          {paramDefs.length > 0 ? (
            paramDefs.map((p) => (
              <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <label style={{ fontSize: 10, minWidth: 70, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.label ?? p.name}>
                  {p.label ?? p.name}
                  {p.required && <span style={{ color: 'var(--color-danger)' }}> *</span>}
                </label>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <ParamControl
                    param={p}
                    value={values[p.name] ?? ''}
                    onChange={(v) => onChange(ds.id, { ...values, [p.name]: v })}
                  />
                </div>
              </div>
            ))
          ) : (
            // No declared params — free key/value
            <FreeParamRows dsId={ds.id} values={values} onChange={onChange} />
          )}
        </div>
      )}
    </div>
  );
}

function FreeParamRows({
  dsId,
  values,
  onChange,
}: {
  dsId: string;
  values: Record<string, string>;
  onChange: (dsId: string, params: Record<string, string>) => void;
}) {
  const t = useTranslations('reports.designer.preview');
  const entries = Object.entries(values);
  const rows = entries.length > 0 ? entries : [['', ''] as [string, string]];

  function set(oldKey: string, newKey: string, val: string) {
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      if (k === oldKey) { if (newKey) next[newKey] = val; }
      else next[k] = v;
    }
    if (!oldKey && newKey) next[newKey] = val;
    onChange(dsId, next);
  }

  return (
    <>
      {rows.map(([k, v], i) => (
        <div key={i} style={{ display: 'flex', gap: 3, marginBottom: 3 }}>
          <input
            value={k}
            onChange={(e) => set(k, e.target.value, v)}
            placeholder={t('keyPlaceholder')}
            style={{ width: '44%', height: 22, fontSize: 11, padding: '0 4px', border: '1px solid var(--color-border)', borderRadius: 3, background: 'var(--color-bg)' }}
          />
          <input
            value={v}
            onChange={(e) => set(k, k, e.target.value)}
            placeholder={t('valuePlaceholder')}
            style={{ flex: 1, height: 22, fontSize: 11, padding: '0 4px', border: '1px solid var(--color-border)', borderRadius: 3, background: 'var(--color-bg)' }}
          />
          {k && (
            <button type="button" onClick={() => { const n = { ...values }; delete n[k]; onChange(dsId, n); }} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', padding: 0, lineHeight: 1 }}>
              <i className="pi pi-times" style={{ fontSize: 9 }} />
            </button>
          )}
        </div>
      ))}
      {entries.length > 0 && (
        <button type="button" onClick={() => onChange(dsId, { ...values, '': '' })} style={{ fontSize: 10, color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0' }}>
          {t('addParam')}
        </button>
      )}
    </>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

interface LivePreviewPanelProps {
  canvasState: CanvasState;
  selectedElementIds: string[];
  templateId: string;
  datasources?: Datasource[];
}

// Module-level cache for the whitelisted-query defs (/api/reports/queries). They
// are near-static, so cache the in-flight promise for a few minutes — this dedupes
// concurrent callers and avoids a refetch every time the preview panel reopens.
let queriesDefsCache: { at: number; promise: Promise<{ queries: { key: string; params?: ParameterDef[] }[] }> } | null = null;
function fetchWhitelistedQueryDefs(): Promise<{ queries: { key: string; params?: ParameterDef[] }[] }> {
  const now = Date.now();
  if (queriesDefsCache && now - queriesDefsCache.at < 5 * 60_000) return queriesDefsCache.promise;
  const promise = fetch('/api/reports/queries', { credentials: 'include' })
    .then((r) => (r.ok ? r.json() : { queries: [] }) as Promise<{ queries: { key: string; params?: ParameterDef[] }[] }>)
    .catch(() => { queriesDefsCache = null; return { queries: [] }; });
  queriesDefsCache = { at: now, promise };
  return promise;
}

function loadPreviewStorage(templateId: string): { dsParams: DsParamState; mode: 'mock' | 'real'; zoom: number } {
  if (typeof window === 'undefined') return { dsParams: {}, mode: 'mock', zoom: 0.5 };
  try {
    const raw = localStorage.getItem(`rpt-preview:${templateId}`);
    if (!raw) return { dsParams: {}, mode: 'mock', zoom: 0.5 };
    return { dsParams: {}, mode: 'mock', zoom: 0.5, ...JSON.parse(raw) as object };
  } catch { return { dsParams: {}, mode: 'mock', zoom: 0.5 }; }
}

export function LivePreviewPanel({ canvasState, selectedElementIds, templateId, datasources = [] }: LivePreviewPanelProps) {
  const t = useTranslations('reports.designer.preview');
  const [previewZoom, setPreviewZoom] = useState(() => loadPreviewStorage(templateId).zoom);
  const [mode, setMode] = useState<'mock' | 'real'>(() => loadPreviewStorage(templateId).mode);
  const [resolvedData, setResolvedData] = useState<Record<string, unknown[]>>({});

  const [dsParams, setDsParams] = useState<DsParamState>(() => loadPreviewStorage(templateId).dsParams);

  // Declared params per whitelisted query (so an internal datasource with empty
  // `params` still gets the friendly entity/enum controls). Only fetched when an
  // internal datasource is present (the only consumer) — keeps mount side-effect
  // free for templates without one.
  const hasInternalDs = datasources.some((d) => d.type === 'internal');
  const [queryParamsByKey, setQueryParamsByKey] = useState<Record<string, ParameterDef[]>>({});
  useEffect(() => {
    if (!hasInternalDs) return;
    let cancelled = false;
    // Cached + deduped (module-level, 5-min TTL) — no refetch on every reopen.
    void fetchWhitelistedQueryDefs().then((d) => {
      if (cancelled) return;
      setQueryParamsByKey(Object.fromEntries((d.queries ?? []).map((q) => [q.key, q.params ?? []])));
    });
    return () => { cancelled = true; };
  }, [hasInternalDs]);

  // Persist params, mode, and zoom across panel close/reopen
  useEffect(() => {
    try {
      localStorage.setItem(`rpt-preview:${templateId}`, JSON.stringify({ dsParams, mode, zoom: previewZoom }));
    } catch { /* storage full or unavailable */ }
  }, [templateId, dsParams, mode, previewZoom]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const currentPage = canvasState.pages.find((p) => p.id === canvasState.selectedPageId) ?? canvasState.pages[0];
  // The page-number element reflects the page it sits on; the preview shows one
  // page at a time, so use the visible page's 1-based index.
  const pageNumberIndex = Math.max(1, canvasState.pages.findIndex((p) => p.id === currentPage?.id) + 1);
  const [pw, ph] = PAGE_SIZES_PT[currentPage?.size ?? 'A4'] ?? [595, 842];
  const pageW = (currentPage?.orientation === 'landscape' ? ph! : pw!) * PT_TO_PX;
  const pageH = (currentPage?.orientation === 'landscape' ? pw! : ph!) * PT_TO_PX;
  const elements = currentPage?.elements ?? [];

  // Stable key of the datasource ids referenced on this page — changes only when
  // the SET of referenced datasources changes, NOT when elements move/resize. The
  // mock build + datasource classification memoize on this, so editing the canvas
  // with the preview open no longer recomputes them on every frame.
  const referencedKey = useMemo(() => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const el of elements) {
      const id = el.props['datasourceId'] as string | undefined;
      if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
    }
    return ids.join('|');
  }, [elements]);
  const referencedDsIds = useMemo(() => (referencedKey ? referencedKey.split('|') : []), [referencedKey]);

  const mockData = useMemo(() => buildMockData(referencedDsIds, datasources), [referencedDsIds, datasources]);
  const { paramDatasources, prismaQueryDatasources, externalDatasources } = useMemo(
    () => collectDatasourcesByType(referencedDsIds, datasources),
    [referencedDsIds, datasources],
  );
  const allPreviewDatasources = useMemo(
    () => [...paramDatasources, ...prismaQueryDatasources, ...externalDatasources],
    [paramDatasources, prismaQueryDatasources, externalDatasources],
  );

  useEffect(() => {
    if (mode === 'mock') setResolvedData(mockData);
  }, [mode, mockData]);

  // Seed static datasources when switching to real
  useEffect(() => {
    if (mode !== 'real') return;
    const base: Record<string, unknown[]> = {};
    const dsMap = new Map(datasources.map((d) => [d.id, d]));
    const seen = new Set<string>();
    for (const rawId of referencedDsIds) {
      const ds = resolveDsConfig(rawId, dsMap, datasources);
      if (!ds || seen.has(ds.id)) continue;
      seen.add(ds.id);
      if (ds.type === 'static') {
        const rows = Array.isArray(ds.data) ? ds.data as Record<string, unknown>[] : (ds.data ? [ds.data as Record<string, unknown>] : []);
        base[ds.id] = applyCalcColumns(rows, ds.columns);
      }
    }
    setResolvedData((prev) => withFirstDsAlias({ ...prev, ...base }, datasources));
  }, [mode, referencedDsIds, datasources]);

  // Real mode is MANUAL (§18): data is fetched only when the user clicks
  // "Actualizar" (handleFetchAll), never automatically on mode switch. Static
  // datasources are still seeded above since they need no network call.

  const handleFetchAll = useCallback(async () => {
    if (allPreviewDatasources.length === 0) return;
    setFetching(true);
    setFetchError(null);
    const csrf = getCsrfToken();
    try {
      const results = await Promise.all(
        allPreviewDatasources.map(async (ds) => {
          let body: Record<string, unknown>;
          if (ds.type === 'prisma-query') {
            body = {
              type: 'prisma-query', model: ds.model, where: ds.where, select: ds.select, orderBy: ds.orderBy,
              // Entered values + their declared defs so {{tokens}} resolve (typed) in the preview.
              params: dsParams[ds.id] ?? {},
              paramDefs: ds.params ?? [],
            };
          } else if (ds.type === 'rest-api') {
            body = { type: 'rest-api', url: ds.url, params: dsParams[ds.id] ?? {} };
          } else if (ds.type === 'graphql') {
            body = { type: 'graphql', url: ds.url, graphqlQuery: ds.graphqlQuery, params: dsParams[ds.id] ?? {} };
          } else {
            if (!ds.queryKey) return null;
            body = { type: 'internal', queryKey: ds.queryKey, params: dsParams[ds.id] ?? {} };
          }
          const res = await fetch('/api/reports/datasources/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
            credentials: 'include',
            body: JSON.stringify(body),
          });
          const data = await res.json() as { rows?: unknown[]; error?: { code: string } };
          if (!res.ok) throw new Error(data.error?.code ?? 'error');
          return { id: ds.id, rows: applyCalcColumns((data.rows ?? []) as Record<string, unknown>[], ds.columns) };
        }),
      );
      const patch: Record<string, unknown[]> = {};
      for (const r of results) { if (r) patch[r.id] = r.rows as unknown[]; }
      setResolvedData((prev) => withFirstDsAlias({ ...prev, ...patch }, datasources));
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : t('fetchError'));
    } finally {
      setFetching(false);
    }
  }, [allPreviewDatasources, dsParams, datasources, t]);

  function handleDsParamChange(dsId: string, params: Record<string, string>) {
    setDsParams((prev) => ({ ...prev, [dsId]: params }));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderBottom: '1px solid var(--color-border)', flexShrink: 0, flexWrap: 'wrap' }}>
        <Button label={t('modeMock')} size="small" severity="secondary" outlined={mode !== 'mock'} text={mode !== 'mock'} onClick={() => setMode('mock')} style={{ fontSize: 11 }} />
        <Button label={t('modeReal')} size="small" severity="secondary" outlined={mode !== 'real'} text={mode !== 'real'} onClick={() => setMode('real')} style={{ fontSize: 11 }} />
        <input
          type="range" min={25} max={200} value={Math.round(previewZoom * 100)}
          onChange={(e) => setPreviewZoom(Number(e.target.value) / 100)}
          style={{ width: 60 }}
        />
        <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', minWidth: 30 }}>{Math.round(previewZoom * 100)}%</span>
      </div>

      {/* Real mode: param inputs only for internal (whitelisted) datasources */}
      {mode === 'real' && allPreviewDatasources.length > 0 && (
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--color-border)', flexShrink: 0 }}>
          {paramDatasources.length > 0 && (
            <>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                {t('parameters')}
              </div>
              {paramDatasources.map((ds) => (
                <DatasourceParamSection
                  key={ds.id}
                  ds={ds}
                  values={dsParams[ds.id] ?? {}}
                  onChange={handleDsParamChange}
                  queryParamsByKey={queryParamsByKey}
                />
              ))}
            </>
          )}
          {prismaQueryDatasources.length > 0 && (
            <div style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginBottom: 4, fontStyle: 'italic' }}>
              <i className="pi pi-database" style={{ marginRight: 4, fontSize: 9 }} />
              {t('prismaLoadHint', { names: prismaQueryDatasources.map((d) => d.name ?? d.model ?? d.id).join(', ') })}
            </div>
          )}
          {externalDatasources.length > 0 && (
            <div style={{ fontSize: 10, color: 'var(--color-text-secondary)', marginBottom: 4, fontStyle: 'italic' }}>
              <i className="pi pi-globe" style={{ marginRight: 4, fontSize: 9 }} />
              {t('externalCallHint', { names: externalDatasources.map((d) => d.name ?? d.url ?? d.id).join(', ') })}
            </div>
          )}
          {fetchError && (
            <p style={{ fontSize: 10, color: 'var(--color-danger)', marginBottom: 4 }}>{fetchError}</p>
          )}
          <Button
            label={t('refresh')}
            icon={fetching ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'}
            size="small"
            onClick={() => void handleFetchAll()}
            disabled={fetching}
            style={{ fontSize: 11 }}
          />
        </div>
      )}

      {/* Mock mode: notice if datasource has no sampleData configured */}
      {mode === 'mock' && (
        (() => {
          const missing = datasources.filter((ds) =>
            ds.type !== 'static' && !ds.sampleData &&
            referencedDsIds.includes(ds.id)
          );
          if (missing.length === 0) return null;
          return (
            <div style={{ padding: '4px 8px', background: 'var(--color-warning-bg, #fef3c7)', fontSize: 10, color: 'var(--color-warning, #92400e)', flexShrink: 0 }}>
              <i className="pi pi-exclamation-triangle" style={{ marginRight: 4 }} />
              {t('missingSampleData', { names: missing.map((d) => d.name ?? d.queryKey ?? d.id).join(', ') })}
            </div>
          );
        })()
      )}

      {/* Canvas — center the page with `margin: auto` (NOT flex justify-content):
           with flex centering, a page larger than the viewport overflows past the
           scroll origin and the top/left edges become unreachable. margin:auto
           centers when the page is smaller and collapses to 0 when it's larger,
           so the scrollbars reach every edge. */}
      <div style={{ flex: 1, overflow: 'auto', background: 'var(--color-surface-secondary)', padding: 16 }}>
        <div style={{ position: 'relative', width: pageW * previewZoom, height: pageH * previewZoom, margin: 'auto' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, width: pageW, height: pageH, background: '#fff', boxShadow: '0 2px 16px rgba(0,0,0,0.12)', transformOrigin: 'top left', transform: `scale(${previewZoom})` }}>
            {/* Header / footer zones — mirror the render engines (zoneToHtml /
                renderZone): a band at the top/bottom whose elements are positioned
                relative to the band. The live preview omitted these, so headers and
                footers were invisible here even though the generated PDF has them. */}
            {([
              { zone: canvasState.header, where: 'header' as const },
              { zone: canvasState.footer, where: 'footer' as const },
            ]).map(({ zone, where }) => {
              if (!zone || zone.enabled === false || !zone.elements?.length) return null;
              const bandH = (zone.height ?? 40) * PT_TO_PX;
              const bandTop = where === 'footer' ? pageH - bandH : 0;
              return (
                <div key={where} style={{ position: 'absolute', top: bandTop, left: 0, width: pageW, height: bandH, overflow: 'hidden' }}>
                  {zone.elements.map((el) => {
                    // Display condition: hide the element when its condition is falsy,
                    // matching both PDF engines (evaluated against its datasource row).
                    if (!evaluateConditional(el.conditionalExpr, boundRow(el, resolvedData))) return null;
                    return (
                    <div
                      key={el.id}
                      style={{ position: 'absolute', left: el.x * PT_TO_PX, top: el.y * PT_TO_PX, width: el.w * PT_TO_PX, height: el.h * PT_TO_PX }}
                    >
                      <ElementRenderer element={el} mode="preview" mockData={resolvedData} pageIndex={pageNumberIndex} totalPages={canvasState.pages.length} />
                    </div>
                    );
                  })}
                </div>
              );
            })}
            {(() => {
              // The header is a reserved band at the top: offset the body down by
              // its height so top-of-page content doesn't sit under the header —
              // matching the designer (stacked) and the render engines.
              const hz = canvasState.header;
              const headerOffsetPx = hz && hz.enabled !== false ? (hz.height ?? 40) * PT_TO_PX : 0;
              return elements.map((el) => {
              if (!el.visible) return null;
              // Display condition: hide the element when its condition is falsy,
              // matching both PDF engines (evaluated against its datasource row).
              if (!evaluateConditional(el.conditionalExpr, boundRow(el, resolvedData))) return null;
              const isSelected = selectedElementIds.includes(el.id);
              const dsId = el.props['datasourceId'] as string | undefined;
              const hasMissingData = (el.binding && dsId && !resolvedData[dsId]) || (dsId && !resolvedData[dsId]);
              // Dimming (§18): when there is a selection, fade non-selected
              // elements so the selected one stands out.
              const hasSelection = selectedElementIds.length > 0;
              const dimmed = hasSelection && !isSelected;
              return (
                <div
                  key={el.id}
                  style={{
                    position: 'absolute',
                    left: el.x * PT_TO_PX,
                    top: el.y * PT_TO_PX + headerOffsetPx,
                    width: el.w * PT_TO_PX,
                    height: el.h * PT_TO_PX,
                    outline: isSelected ? '2px solid #f59e0b' : hasMissingData ? '2px solid #f97316' : undefined,
                    outlineOffset: isSelected ? 1 : undefined,
                    opacity: dimmed ? 0.4 : 1,
                    transition: 'opacity 0.15s ease',
                  }}
                >
                  <ElementRenderer
                    element={el}
                    mode="preview"
                    mockData={resolvedData}
                    pageIndex={pageNumberIndex}
                    totalPages={canvasState.pages.length}
                  />
                </div>
              );
              });
            })()}
            {/* Page margin guide (matches the designer's safe-area) */}
            {currentPage?.margins && (
              <div
                style={{
                  position: 'absolute',
                  pointerEvents: 'none',
                  top: currentPage.margins.top * PT_TO_PX,
                  left: currentPage.margins.left * PT_TO_PX,
                  right: currentPage.margins.right * PT_TO_PX,
                  bottom: currentPage.margins.bottom * PT_TO_PX,
                  border: '1px dashed rgba(99,102,241,0.35)',
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div style={{ padding: '3px 8px', borderTop: '1px solid var(--color-border)', display: 'flex', gap: 12, fontSize: 10, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
        <span><span style={{ display: 'inline-block', width: 8, height: 8, background: '#f59e0b', borderRadius: 2, marginRight: 3 }} />{t('legendSelected')}</span>
        <span><span style={{ display: 'inline-block', width: 8, height: 8, background: '#f97316', borderRadius: 2, marginRight: 3 }} />{t('legendNoData')}</span>
        <span style={{ marginLeft: 'auto' }}>{mode === 'mock' ? t('legendMockData') : t('legendRealData')}</span>
      </div>
    </div>
  );
}
