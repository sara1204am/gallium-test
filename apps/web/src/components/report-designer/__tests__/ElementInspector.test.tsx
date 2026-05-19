// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import { ElementInspector } from '../inspector';
import { useReportCanvas } from '../useReportCanvas';
import { makeCanvas, makeCanvasWithElement, renderWithProviders } from './test-utils';

describe('ElementInspector', () => {
  it('shows the page-config panel when nothing is selected', () => {
    const { result } = renderHook(() => useReportCanvas(makeCanvas()));
    renderWithProviders(
      <ElementInspector
        controller={result.current}
        columnsBySource={{}}
        selected={null}
        onReassign={vi.fn()}
      />,
    );
    expect(
      screen.getByText('Select an element to edit its properties.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Page size')).toBeInTheDocument();
  });

  it('shows position, band and element sections when an element is selected', () => {
    const { result } = renderHook(() =>
      useReportCanvas(makeCanvasWithElement()),
    );
    renderWithProviders(
      <ElementInspector
        controller={result.current}
        columnsBySource={{}}
        selected={{
          bandKind: 'title',
          elementId: '11111111-1111-4111-8111-111111111111',
        }}
        onReassign={vi.fn()}
      />,
    );
    expect(screen.getByText('Position & size')).toBeInTheDocument();
    expect(screen.getByText('Band')).toBeInTheDocument();
    expect(screen.getByText('Element')).toBeInTheDocument();
  });

  it('mounts the RD-2 element inspector for the selected element', () => {
    const { result } = renderHook(() =>
      useReportCanvas(makeCanvasWithElement()),
    );
    renderWithProviders(
      <ElementInspector
        controller={result.current}
        columnsBySource={{}}
        selected={{
          bandKind: 'title',
          elementId: '11111111-1111-4111-8111-111111111111',
        }}
        onReassign={vi.fn()}
      />,
    );
    // The slot delegates to RD-2's binding inspector; the label editor shows
    // the element's text in its textarea.
    expect(screen.getByDisplayValue('Report title')).toBeInTheDocument();
  });
});
