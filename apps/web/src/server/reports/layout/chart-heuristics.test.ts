import { describe, it, expect } from 'vitest';
import { pickChartType, resolveChartType, type ColumnKind } from './chart-heuristics';

function typer(map: Record<string, ColumnKind>) {
  return (f: string) => map[f];
}

describe('pickChartType (heuristic rules)', () => {
  it('date x-axis → line (time series)', () => {
    expect(pickChartType({ xField: 'mes', yField: 'total', getType: typer({ mes: 'date', total: 'number' }) })).toBe('line');
  });

  it('numeric vs numeric → scatter', () => {
    expect(pickChartType({ xField: 'edad', yField: 'puntaje', getType: typer({ edad: 'number', puntaje: 'number' }) })).toBe('scatter');
  });

  it('few categories + numeric → pie', () => {
    const sample = [{ region: 'N' }, { region: 'S' }, { region: 'N' }, { region: 'E' }];
    expect(pickChartType({ xField: 'region', yField: 'ventas', getType: typer({ region: 'text', ventas: 'number' }), sampleData: sample })).toBe('pie');
  });

  it('many categories + numeric → bar', () => {
    const sample = Array.from({ length: 12 }, (_, i) => ({ ciudad: `c${i}` }));
    expect(pickChartType({ xField: 'ciudad', yField: 'ventas', getType: typer({ ciudad: 'text', ventas: 'number' }), sampleData: sample })).toBe('bar');
  });
});

describe('resolveChartType (AI suggestion reconciliation)', () => {
  it('forces line on a date axis regardless of the suggestion', () => {
    expect(resolveChartType('bar', { xField: 'fecha', yField: 'v', getType: typer({ fecha: 'date', v: 'number' }) })).toBe('line');
  });

  it('rejects a pie over a continuous numeric axis', () => {
    expect(resolveChartType('pie', { xField: 'edad', yField: 'p', getType: typer({ edad: 'number', p: 'number' }) })).toBe('scatter');
  });

  it('honors a doughnut suggestion when the heuristic also picks a pie', () => {
    const sample = [{ tipo: 'A' }, { tipo: 'B' }];
    expect(resolveChartType('doughnut', { xField: 'tipo', yField: 'n', getType: typer({ tipo: 'text', n: 'number' }), sampleData: sample })).toBe('doughnut');
  });
});
