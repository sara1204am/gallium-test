// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { Datasource, ParameterDef } from '@ga10/shared';
import enMessages from '../../../../messages/en.json';
import { ParamsStep } from './ParamsStep';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderStep(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>,
  );
}

const ds: Datasource = { id: 'ds1', type: 'internal', queryKey: 'beneficiary-detail' };
const idParam: ParameterDef = { name: 'id', type: 'string', required: true, label: 'Beneficiary' };
const w = enMessages.reports.subscriptions.wizard;

describe('ParamsStep', () => {
  it('starts in incomplete state and reports invalid', async () => {
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: '' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    expect(screen.getByText(w.testIncomplete)).toBeInTheDocument();
    await waitFor(() => expect(onValidChange).toHaveBeenLastCalledWith(false));
  });

  it('runs the preview when params are complete and enables validity on rows', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rows: [{ id: 'abc', firstName: 'María' }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: 'abc' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/reports/datasources/preview', expect.anything()), { timeout: 3000 });
    await waitFor(() => expect(onValidChange).toHaveBeenLastCalledWith(true), { timeout: 3000 });
  });

  it('previews static (embedded) data without a network call and applies calc columns', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const staticDs = {
      id: 'ds-static', type: 'static',
      data: [{ precio: 100, costo: 60 }],
      columns: [
        { key: 'precio', label: 'Precio', type: 'number', visible: true },
        { key: '_calc_1', label: 'Utilidad', type: 'number', visible: true, isCalculated: true, expression: '{{precio}}-{{costo}}' },
      ],
    } as unknown as Datasource;
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={staticDs} params={[]} values={{}} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    await waitFor(() => expect(onValidChange).toHaveBeenLastCalledWith(true), { timeout: 3000 });
    expect(fetchMock).not.toHaveBeenCalled();      // no preview endpoint for static data
    expect(screen.getByText('40')).toBeInTheDocument(); // calc value (100 - 60) shown
  });

  it('shows the no-data-source notice (not the parameters error) for a report with no params and no datasource', async () => {
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={undefined} params={[]} values={{}} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    // No-params hint and the honest no-datasource notice; never the "check the
    // parameters" message, since there are none.
    expect(screen.getByText(w.noParamsHint)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(w.testNoDatasource)).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.queryByText(w.testErrorParams)).not.toBeInTheDocument();
    expect(screen.queryByText(w.testError)).not.toBeInTheDocument();
  });

  it('reports invalid when the preview returns no rows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rows: [] }) }));
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: 'zzz' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    await waitFor(() => expect(screen.getByText(w.testEmpty)).toBeInTheDocument(), { timeout: 3000 });
    expect(onValidChange).toHaveBeenLastCalledWith(false);
  });
});
