// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { CanvasElement } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { PropertiesPanel } from './PropertiesPanel';

function textEl(): CanvasElement {
  return { id: 'e1', type: 'text', x: 10, y: 10, w: 120, h: 30, locked: false, visible: true, props: { text: 'Hi' } };
}

afterEach(() => {
  cleanup();
  try { window.localStorage.clear(); } catch { /* noop */ }
});

function renderPanel(elements: CanvasElement[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <PropertiesPanel selectedElements={elements} pageId="p1" dispatch={vi.fn()} datasources={[]} />
    </NextIntlClientProvider>,
  );
}

describe('PropertiesPanel accordion (#5 / phase 3A)', () => {
  it('renders the inspector sections as accordion headers for a text element', () => {
    renderPanel([textEl()]);
    // A text element exposes Position / Style / Data / Element sections.
    expect(screen.getByText('Position')).toBeInTheDocument();
    expect(screen.getByText('Style')).toBeInTheDocument();
    expect(screen.getByText('Data')).toBeInTheDocument();
    expect(screen.getByText('Element')).toBeInTheDocument();
  });

  it('shows the empty prompt when nothing is selected', () => {
    renderPanel([]);
    expect(screen.queryByText('Position')).not.toBeInTheDocument();
  });

  it('renders a drag handle per section for reordering (#5 / 3C)', () => {
    renderPanel([textEl()]);
    // One reorder handle per visible section (Position/Style/Data/Element).
    expect(screen.getAllByLabelText('reorder').length).toBe(4);
  });
});
