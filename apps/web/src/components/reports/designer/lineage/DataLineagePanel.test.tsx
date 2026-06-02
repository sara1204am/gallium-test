// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasState, CanvasElement, Datasource } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { DataLineagePanel } from './DataLineagePanel';

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

function el(p: Partial<CanvasElement>): CanvasElement {
  return { id: 'e', type: 'text', x: 0, y: 0, w: 50, h: 20, locked: false, visible: true, props: {}, ...p };
}

function canvas(elements: CanvasElement[]): CanvasState {
  return {
    schemaVersion: 1,
    pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 }, elements }],
    selectedPageId: 'p1',
    selectedElementIds: [],
  };
}

afterEach(() => cleanup());

describe('DataLineagePanel (C-3)', () => {
  it('traces binding -> datasource(type/config) -> formula/format for a bound element', () => {
    const ds: Datasource[] = [{ id: 'ds1', name: 'Beneficiarios', type: 'prisma-query', model: 'beneficiary' }];
    const c = canvas([
      el({ id: 'e1', binding: 'firstName', formula: 'SUM(rows.x)', props: { datasourceId: 'ds1', format: 'currency' } }),
    ]);

    renderIntl(<DataLineagePanel canvasState={c} selectedElementIds={[]} datasources={ds} dispatch={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('Beneficiarios')).toBeInTheDocument();
    expect(screen.getByText('prisma-query')).toBeInTheDocument();
    expect(screen.getByText('model: beneficiary')).toBeInTheDocument();
    // The binding/formula/format chain is shown for the element.
    expect(screen.getAllByText(/firstName/).length).toBeGreaterThan(0);
    expect(screen.getByText(/SUM\(rows\.x\)/)).toBeInTheDocument();
    expect(screen.getByText(/fmt: currency/)).toBeInTheDocument();
  });

  it('marks a misconfigured datasource as error (no model)', () => {
    const ds: Datasource[] = [{ id: 'ds1', type: 'prisma-query' }];
    const c = canvas([el({ id: 'e1', binding: 'x', props: { datasourceId: 'ds1' } })]);
    renderIntl(<DataLineagePanel canvasState={c} selectedElementIds={[]} datasources={ds} dispatch={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('missing model')).toBeInTheDocument();
  });
});
