'use client';
import React, { useMemo } from 'react';
import { Button } from 'primereact/button';
import type { CanvasState } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';

interface DataLineagePanelProps {
  canvasState: CanvasState;
  selectedElementIds: string[];
  dispatch: React.Dispatch<CanvasAction>;
  onClose: () => void;
}

interface DatasourceNode {
  id: string;
  label: string;
  elementIds: string[];
  health: 'ok' | 'empty' | 'error';
}

export function DataLineagePanel({ canvasState, selectedElementIds, dispatch, onClose }: DataLineagePanelProps) {
  const currentPage = canvasState.pages.find((p) => p.id === canvasState.selectedPageId) ?? canvasState.pages[0];

  // Derive datasource graph from canvasJson bindings
  const nodes = useMemo<DatasourceNode[]>(() => {
    const dsMap = new Map<string, DatasourceNode>();

    for (const el of (currentPage?.elements ?? [])) {
      if (!el.binding) continue;
      const [dsKey] = el.binding.split('.');
      const key = dsKey ?? el.binding;
      if (!dsMap.has(key)) {
        dsMap.set(key, {
          id: key,
          label: key,
          elementIds: [],
          health: 'ok', // in mock mode always ok
        });
      }
      dsMap.get(key)!.elementIds.push(el.id);
    }

    return [...dsMap.values()];
  }, [currentPage]);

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
        DATA LINEAGE
        <Button icon="pi pi-times" size="small" text severity="secondary" onClick={onClose} style={{ width: 20, height: 20, padding: 0 }} />
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
        {nodes.length === 0 && (
          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: 16 }}>
            No hay bindings de datos configurados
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

                {/* Linked elements */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {linkedElements.map((el) => {
                    const isElSelected = selectedElementIds.includes(el.id);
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
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        <i className={`pi ${typeIcon(el.type)}`} style={{ fontSize: 9 }} />
                        {String(el.props['name'] ?? el.binding ?? el.id).slice(0, 20)}
                      </div>
                    );
                  })}
                </div>

                <div style={{ marginTop: 4, fontSize: 9, color: 'var(--color-text-secondary)' }}>
                  {node.elementIds.length} elemento{node.elementIds.length !== 1 ? 's' : ''}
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
