// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasZone } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { HeaderFooterPresetOptions, isZoneDirty } from './HeaderFooterPresetButton';

afterEach(() => cleanup());

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('isZoneDirty', () => {
  it('is false for empty, disabled, or clean-preset zones', () => {
    expect(isZoneDirty(undefined)).toBe(false);
    expect(isZoneDirty({ enabled: false, height: 40, elements: [] })).toBe(false);
    const cleanPreset: CanvasZone = { enabled: true, height: 60, presetId: 'band',
      elements: [{ id: 'a', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: {} }] };
    expect(isZoneDirty(cleanPreset)).toBe(false);
  });
  it('is true for an enabled zone with elements and no presetId', () => {
    const custom: CanvasZone = { enabled: true, height: 60,
      elements: [{ id: 'a', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: {} }] };
    expect(isZoneDirty(custom)).toBe(true);
  });
});

describe('HeaderFooterPresetOptions', () => {
  it('renders the 3 styles plus None and marks the active one', () => {
    renderIntl(<HeaderFooterPresetOptions activeId="band" onSelect={vi.fn()} primaryColor="#2563eb" />);
    expect(screen.getByText('Corporate band')).toBeInTheDocument();
    expect(screen.getByText('Minimal editorial')).toBeInTheDocument();
    expect(screen.getByText('Side accent')).toBeInTheDocument();
    expect(screen.getByText('None (blank)')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument(); // active badge on band
  });

  it('calls onSelect with the style id when a style is clicked', () => {
    const onSelect = vi.fn();
    renderIntl(<HeaderFooterPresetOptions activeId={null} onSelect={onSelect} primaryColor="#2563eb" />);
    fireEvent.click(screen.getByText('Minimal editorial'));
    expect(onSelect).toHaveBeenCalledWith('minimal');
  });

  it('calls onSelect with null for the None option', () => {
    const onSelect = vi.fn();
    renderIntl(<HeaderFooterPresetOptions activeId="band" onSelect={onSelect} primaryColor="#2563eb" />);
    fireEvent.click(screen.getByText('None (blank)'));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});
