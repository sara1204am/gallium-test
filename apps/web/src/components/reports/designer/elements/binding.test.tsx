// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasElement } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { boundRow } from './binding';
import { TextElement } from './TextElement';

afterEach(() => cleanup());

function el(props: Record<string, unknown>, extra: Partial<CanvasElement> = {}): CanvasElement {
  return { id: 't1', type: 'text', x: 0, y: 0, w: 100, h: 20, locked: false, visible: true, props, ...extra };
}

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('boundRow', () => {
  it('returns the first row of the element datasource (keyed by datasourceId)', () => {
    expect(boundRow(el({ datasourceId: 'ds1' }), { ds1: [{ nombre: 'Ana' }, { nombre: 'Bob' }] })).toEqual({ nombre: 'Ana' });
  });
  it('resolves the __ds__ alias key', () => {
    expect(boundRow(el({ datasourceId: '__ds__' }), { __ds__: [{ x: 1 }] })).toEqual({ x: 1 });
  });
  it('returns {} when there is no datasource, no rows, or a mismatch', () => {
    expect(boundRow(el({}), { ds1: [{ a: 1 }] })).toEqual({});
    expect(boundRow(el({ datasourceId: 'ds1' }), { ds1: [] })).toEqual({});
    expect(boundRow(el({ datasourceId: 'nope' }), { ds1: [{ a: 1 }] })).toEqual({});
  });
});

describe('TextElement binding (mirrors the backend resolveText)', () => {
  it('renders the bound field from the datasource first row, not the raw field name', () => {
    renderIntl(
      <TextElement
        element={el({ content: '—', datasourceId: 'ds1' }, { binding: 'nombre' })}
        mode="preview"
        mockData={{ ds1: [{ nombre: 'María' }] }}
      />,
    );
    expect(screen.getByText('María')).toBeInTheDocument();
  });

  it('resolves a binding through the __ds__ alias key', () => {
    renderIntl(
      <TextElement
        element={el({ content: '—', datasourceId: '__ds__' }, { binding: 'status' })}
        mode="preview"
        mockData={{ __ds__: [{ status: 'active' }] }}
      />,
    );
    expect(screen.getByText('active')).toBeInTheDocument();
  });

  it('interpolates {{token}} content from the datasource row', () => {
    renderIntl(
      <TextElement
        element={el({ content: 'Hola {{nombre}}', datasourceId: 'ds1' })}
        mode="preview"
        mockData={{ ds1: [{ nombre: 'Sofía' }] }}
      />,
    );
    expect(screen.getByText('Hola Sofía')).toBeInTheDocument();
  });
});
