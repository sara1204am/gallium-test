// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasState } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';

// Mock the element renderer to a simple tagged div so we can locate wrappers.
vi.mock('../elements/ElementRenderer', () => ({
  ElementRenderer: ({ element }: { element: { id: string } }) => `el:${element.id}`,
}));

import { LivePreviewPanel } from './LivePreviewPanel';

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

function canvas(): CanvasState {
  return {
    schemaVersion: 1,
    pages: [{
      id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 },
      elements: [
        { id: 'e1', type: 'text', x: 0, y: 0, w: 50, h: 20, locked: false, visible: true, props: {} },
        { id: 'e2', type: 'text', x: 0, y: 30, w: 50, h: 20, locked: false, visible: true, props: {} },
      ],
    }],
    selectedPageId: 'p1',
    selectedElementIds: [],
  };
}

afterEach(() => { cleanup(); localStorage.clear(); });
beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });

describe('LivePreviewPanel (C-4)', () => {
  it('dims non-selected elements when a selection exists', () => {
    renderIntl(<LivePreviewPanel canvasState={canvas()} selectedElementIds={['e1']} templateId="t1" datasources={[]} />);

    expect((screen.getByText('el:e1') as HTMLElement).style.opacity).toBe('1');
    expect((screen.getByText('el:e2') as HTMLElement).style.opacity).toBe('0.4');
  });

  it('does not dim anything when there is no selection', () => {
    renderIntl(<LivePreviewPanel canvasState={canvas()} selectedElementIds={[]} templateId="t2" datasources={[]} />);
    expect((screen.getByText('el:e1') as HTMLElement).style.opacity).toBe('1');
    expect((screen.getByText('el:e2') as HTMLElement).style.opacity).toBe('1');
  });

  it('does NOT auto-fetch when mounting in real mode (manual only)', () => {
    localStorage.setItem('rpt-preview:t3', JSON.stringify({ dsParams: {}, mode: 'real', zoom: 0.5 }));
    const ds = [{ id: 'd1', type: 'prisma-query' as const, model: 'beneficiary' }];
    const c = canvas();
    c.pages[0]!.elements[0]!.props = { datasourceId: 'd1' };

    renderIntl(<LivePreviewPanel canvasState={c} selectedElementIds={[]} templateId="t3" datasources={ds} />);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
