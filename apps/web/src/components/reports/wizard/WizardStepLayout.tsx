'use client';
// [WIZ-EPIC]
import React, { useState } from 'react';
import { Button } from 'primereact/button';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
  onFinish: (canvasJson: unknown | null) => Promise<void>;
}

export function WizardStepLayout({ data, onUpdate, onFinish }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const columns = data.columns ?? [];
  const rowMode = data.prismaConfig?.rowMode ?? data.internalConfig?.rowMode ?? 'multiple';

  async function generateLayout() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reports/wizard/ai-generate-layout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name || 'Reporte de Gallium',
          description: data.description,
          rowMode,
          columns: columns.map((c) => ({ key: c.key, label: c.label, type: c.type })),
          // Real rows → the AI picks the right columns/charts and the engine sizes
          // table columns proportionally (auto-layout enrichment).
          sampleData: (data.finalData ?? data.rawData ?? []).slice(0, 30),
        }),
      });
      if (!res.ok) {
        const errData = await res.json() as { error?: { code?: string; details?: unknown } };
        const d = errData.error?.details;
        throw new Error(typeof d === 'string' ? d : errData.error?.code ?? `Error ${res.status}`);
      }
      const layout = await res.json() as unknown;
      onUpdate({ generatedCanvasState: layout, aiLayoutAccepted: true });
      await onFinish(layout);
      // loading stays true while navigating — component will unmount
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  }

  function handleManual() {
    if (loading) return;
    setLoading(true);
    onUpdate({ generatedCanvasState: null, aiLayoutAccepted: false });
    void onFinish(null);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Diseño de Reporte con IA</h2>
        <p className="text-sm text-gray-500 mt-1">
          Elegí cómo querés estructurar el diseño visual de tu reporte. La IA puede pre-estructurarlo por vos en segundos.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        {/* Opción 1: IA */}
        <div
          style={{
            border: '2px solid #e5e7eb', borderRadius: 12, padding: 20,
            background: '#fff', display: 'flex', flexDirection: 'column', gap: 12,
            cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, transition: 'all 0.2s',
          }}
          onClick={() => { if (!loading) void generateLayout(); }}
        >
          <span style={{ fontSize: 10, fontWeight: 'bold', color: '#fff', background: '#3b82f6', padding: '2px 8px', borderRadius: 999, alignSelf: 'flex-start' }}>
            RECOMENDADO
          </span>
          <div>
            <h3 className="font-semibold text-gray-800 text-base">✨ Diseñar con IA</h3>
            <p className="text-xs text-gray-500 mt-1">
              La IA genera un diseño A4 con encabezado, tabla/campos y pie de página en segundos.
            </p>
          </div>
          <Button
            label="Generar con IA"
            icon="pi pi-sparkles"
            className="p-button-sm w-full mt-auto"
            loading={loading}
            disabled={loading}
            onClick={(e) => { e.stopPropagation(); void generateLayout(); }}
          />
        </div>

        {/* Opción 2: Lienzo en blanco */}
        <div
          style={{
            border: '2px solid #e5e7eb', borderRadius: 12, padding: 20,
            background: '#fff', display: 'flex', flexDirection: 'column', gap: 12,
            cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, transition: 'all 0.2s',
          }}
          onClick={() => { if (!loading) handleManual(); }}
        >
          <span style={{ fontSize: 10, fontWeight: 'bold', color: '#4b5563', background: '#e5e7eb', padding: '2px 8px', borderRadius: 999, alignSelf: 'flex-start' }}>
            MANUAL
          </span>
          <div>
            <h3 className="font-semibold text-gray-800 text-base">⬜ Lienzo vacío</h3>
            <p className="text-xs text-gray-500 mt-1">
              Comenzá con una página A4 en blanco y diseñá el reporte desde cero.
            </p>
          </div>
          <Button
            label="Lienzo en blanco"
            icon="pi pi-pencil"
            className="p-button-sm p-button-secondary p-button-outlined w-full mt-auto"
            disabled={loading}
            onClick={(e) => { e.stopPropagation(); handleManual(); }}
          />
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-lg text-gray-500">
          <i className="pi pi-spin pi-spinner text-lg text-blue-600" />
          <span className="text-sm">Creando plantilla, por favor esperá…</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 p-4 bg-red-50 rounded-lg text-red-700 text-sm">
          <i className="pi pi-times-circle text-lg" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
