// [WIZ-EPIC]
import type { ParameterDef } from '@ga10/shared';

export interface WizardColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'currency' | 'boolean';
  currencyCode?: string;  // ISO 4217 — sólo aplica cuando type === 'currency', ej. 'USD', 'ARS'
  visible: boolean;
  isCalculated?: boolean;
  expression?: string;
}

export type DsType = 'static' | 'internal' | 'prisma-query' | 'rest-api';

export interface WizardData {
  name: string;
  description?: string;
  dsType?: DsType;
  rawData?: Record<string, unknown>[];
  finalData?: Record<string, unknown>[];
  columns?: WizardColumn[];

  staticConfig?: {
    source: 'json' | 'csv';
    rawJson?: string;
    fileName?: string;
    sheetName?: string;
  };

  internalConfig?: {
    queryKey: string;
    rowMode: 'single' | 'multiple';
    params?: Record<string, string>;
  };

  prismaConfig?: {
    model: string;
    select: string[];
    where?: Record<string, unknown>;
    orderBy?: { field: string; dir: 'asc' | 'desc' }[];
    rowMode: 'single' | 'multiple';
    take?: number;
    // Parameters declared by {{tokens}} in the where clause (value = parameter).
    params?: ParameterDef[];
  };

  restConfig?: {
    url: string;
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    params?: Record<string, string>;
    body?: string;
  };

  aiLayoutAccepted?: boolean;
  generatedCanvasState?: unknown;
}
