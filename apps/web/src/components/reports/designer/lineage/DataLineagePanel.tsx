'use client';
import type React from 'react';
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { CanvasState, Datasource } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';

type LineageTranslator = ReturnType<typeof useTranslations>;

interface DataLineagePanelProps {
  canvasState: CanvasState;
  selectedElementIds: string[];
  datasources?: Datasource[];
  dispatch: React.Dispatch<CanvasAction>;
  onClose: () => void;
}

interface DatasourceNode {
  id: string;
  label: string;
  type?: string;
  config: string;       // short human summary of the datasource config
  elementIds: string[];
  health: 'ok' | 'empty' | 'error';
}

// One-line summary of a datasource's configuration (brief §17 — trace the source).
function describeDatasource(ds: Datasource | undefined, t: LineageTranslator): { type?: string; config: string; health: 'ok' | 'empty' | 'error' } {
  if (!ds) return { type: undefined, config: t('noDatasource'), health: 'error' };
  switch (ds.type) {
    case 'prisma-query':
      return { type: ds.type, config: ds.model ? t('configModel', { model: ds.model }) : t('missingModel'), health: ds.model ? 'ok' : 'error' };
    case 'rest-api':
    case 'graphql':
      return { type: ds.type, config: ds.url ?? t('missingUrl'), health: ds.url ? 'ok' : 'error' };
    case 'internal':
      return { type: ds.type, config: ds.queryKey ?? t('missingQueryKey'), health: ds.queryKey ? 'ok' : 'error' };
    case 'static': {
      const rows = Array.isArray(ds.data) ? ds.data.length : ds.data != null ? 1 : 0;
      return { type: ds.type, config: t('staticRows', { rows }), health: rows > 0 ? 'ok' : 'empty' };
    }
    default:
      return { type: ds.type, config: '', health: 'ok' };
  }
}

export function DataLineagePanel({ canvasState, selectedElementIds, datasources = [], dispatch, onClose }: DataLineagePanelProps) {
  const t = useTranslations('reports.designer.lineage');
  const currentPage = canvasState.pages.find((p) => p.id === canvasState.selectedPageId) ?? canvasState.pages[0];

  // Build the lineage graph keyed by the REAL datasource id (el.props.datasourceId),
  // falling back to the binding prefix when no datasource is attached. Each node
  // carries the resolved datasource's type/config and a derived health (§17).
  const nodes = useMemo<DatasourceNode[]>(() => {
    const dsById = new Map(datasources.map((d) => [d.id, d]));
    const dsMap = new Map<string, DatasourceNode>();

    for (const el of (currentPage?.elements ?? [])) {
      const dsId = (el.props['datasourceId'] as string | undefined)
        ?? (el.binding ? el.binding.split('.')[0] : undefined);
      if (!dsId) continue;
      if (!dsMap.has(dsId)) {
        const ds = dsById.get(dsId);
        const meta = describeDatasource(ds, t);
        dsMap.set(dsId, {
          id: dsId,
          label: ds?.name ?? dsId,
          type: meta.type,
          config: meta.config,
          elementIds: [],
          health: meta.health,
        });
      }
      dsMap.get(dsId)!.elementIds.push(el.id);
    }

    return [...dsMap.values()];
  }, [currentPage, datasources, t]);

  const selectedDsIds = useMemo(() => {
    const result = new Set<string>();
    for (const elId of selectedElementIds) {
      for (const node of nodes) {
        if (node.elementIds.includes(elId)) result.add(node.id);
      }
    }
    return result;
  }, [selectedElementIds, nodes]);

  const healthColor: Record<string, string> = {
    ok: '#22c55e',
    empty: '#f59e0b',
    error: '#ef4444',
  };

  function selectDataSource(node: DatasourceNode) {
    dispatch({ type: 'SET_SELECTION', elementIds: node.elementIds });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ padding: '4px 8px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
        {t('title')}
        <Button icon="pi pi-times" size="small" text severity="secondary" onClick={onClose} style={{ width: 20, height: 20, padding: 0 }} />
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
        {nodes.length === 0 && (
          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: 16 }}>
            {t('noBindings')}
          </div>
        )}

        {/* Simple node graph using flexbox */}
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {nodes.map((node) => {
            const isHighlighted = selectedDsIds.has(node.id);
            const linkedElements = (currentPage?.elements ?? []).filter((e) => node.elementIds.includes(e.id));

            return (
              <div
                key={node.id}
                onClick={() => selectDataSource(node)}
                style={{
                  border: `2px solid ${isHighlighted ? 'var(--color-primary, #6366f1)' : 'var(--color-border, #e5e7eb)'}`,
                  borderRadius: 8,
                  padding: 10,
                  minWidth: 140,
                  cursor: 'pointer',
                  background: isHighlighted ? 'rgba(99,102,241,0.05)' : 'var(--color-surface, #fff)',
                  transition: 'border-color 150ms',
                }}
              >
                {/* Node header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <span
                    style={{
                      width: 8, height: 8, borderRadius: '50%',
                      background: healthColor[node.health] ?? '#22c55e',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-primary)' }}>
                    {node.label}
                  </span>
                </div>

                {/* Datasource type + config summary (§17) */}
                <div style={{ fontSize: 9, color: 'var(--color-text-secondary)', marginBottom: 6, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {node.type && (
                    <span><i className="pi pi-database" style={{ fontSize: 8, marginRight: 3 }} />{node.type}</span>
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={node.config}>{node.config}</span>
                </div>

                {/* Linked elements with their binding → formula/transform → format chain */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {linkedElements.map((el) => {
                    const isElSelected = selectedElementIds.includes(el.id);
                    const fmt = el.props['format'] as string | undefined;
                    return (
                      <div
                        key={el.id}
                        style={{
                          fontSize: 10,
                          padding: '2px 6px',
                          borderRadius: 4,
                          background: isElSelected ? 'rgba(99,102,241,0.12)' : 'var(--color-surface-secondary, #f9fafb)',
                          color: 'var(--color-text-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 1,
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                          <i className={`pi ${typeIcon(el.type)}`} style={{ fontSize: 9 }} />
                          {String(el.props['name'] ?? el.binding ?? el.id).slice(0, 20)}
                        </span>
                        {/* binding → formula → format chain (only the parts present) */}
                        {(el.binding || el.formula || fmt) && (
                          <span style={{ fontSize: 8, color: 'var(--color-text-secondary)', opacity: 0.85, paddingLeft: 12 }}>
                            {[
                              el.binding ? `↳ ${el.binding}` : null,
                              el.formula ? `ƒ ${el.formula.slice(0, 24)}` : null,
                              fmt ? `fmt: ${fmt}` : null,
                            ].filter(Boolean).join('  ')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div style={{ marginTop: 4, fontSize: 9, color: 'var(--color-text-secondary)' }}>
                  {t('elementCount', { count: node.elementIds.length })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function typeIcon(type: string): string {
  const map: Record<string, string> = {
    text: 'pi-align-left', table: 'pi-table', chart: 'pi-chart-bar',
    qr: 'pi-qrcode', signature: 'pi-pen-to-square',
    image: 'pi-image', barcode: 'pi-barcode',
  };
  return map[type] ?? 'pi-question';
}
