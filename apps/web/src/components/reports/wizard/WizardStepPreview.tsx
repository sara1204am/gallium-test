'use client';
// [WIZ-EPIC]
import React from 'react';
import { DataPreview } from './shared/DataPreview';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepPreview({ data }: Props) {
  const columns = data.columns ?? [];
  const rows = data.rawData ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Vista previa de datos limpios</h2>
        <p className="text-sm text-gray-500 mt-1">
          Revisá cómo quedó estructurado tu conjunto de datos final con las columnas, tipos y transformaciones aplicadas.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.length > 0 && columns.length > 0 ? (
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 16, background: '#fff' }}>
            <DataPreview columns={columns} rows={rows} maxRows={15} totalRows={rows.length} />
          </div>
        ) : (
          <div className="text-center py-12 text-gray-400 italic text-sm border border-dashed border-gray-200 rounded-lg">
            Sin datos o columnas configuradas en los pasos previos.
          </div>
        )}
      </div>
    </div>
  );
}
