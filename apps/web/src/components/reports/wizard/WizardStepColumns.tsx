'use client';
// [WIZ-EPIC]
import React from 'react';
import { ColumnManager } from './shared/ColumnManager';
import { DataPreview } from './shared/DataPreview';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepColumns({ data, onUpdate }: Props) {
  const columns = data.columns ?? [];
  const rows = data.rawData ?? [];
  const isStatic = data.dsType === 'static';

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Columnas</h2>
        <p className="text-sm text-gray-500 mt-1">
          Configurá qué columnas se incluirán en el reporte: nombre, tipo, visibilidad y orden.
        </p>
      </div>

      <ColumnManager
        columns={columns}
        onChange={(cols) => onUpdate({ columns: cols })}
        sampleData={rows}
        showDelete={isStatic}
      />

      {rows.length > 0 && columns.length > 0 && (
        <div>
          <p className="text-sm font-medium text-gray-600 mb-2">Vista previa con la configuración actual</p>
          <DataPreview columns={columns} rows={rows} maxRows={5} totalRows={rows.length} />
        </div>
      )}
    </div>
  );
}
