import type { ReportEngine } from '@ga10/shared';

export type Engine = 'frontend' | 'backend';

interface ComplexityFactors {
  pageCount?: number;
  dataRowCount?: number;
  hasSubreports?: boolean;
  hasComplexCharts?: boolean;
  requiresSignature?: boolean;
  requiresDocusealSignature?: boolean;
  requestedEngine?: ReportEngine;
}

export function selectEngine(factors: ComplexityFactors): Engine {
  if (factors.requestedEngine && factors.requestedEngine !== 'auto') {
    return factors.requestedEngine;
  }
  if (
    factors.requiresSignature ||
    factors.requiresDocusealSignature ||
    (factors.pageCount ?? 0) > 5 ||
    (factors.dataRowCount ?? 0) > 500 ||
    factors.hasSubreports ||
    factors.hasComplexCharts
  ) {
    return 'backend';
  }
  return 'frontend';
}
