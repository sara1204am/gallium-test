// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FormElement } from '@ga10/shared';
import enMessages from '../../../../messages/en.json';
import { FieldList } from './FieldList';
import { toEditorElements, type EditorElement } from './field-element';

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function makeProps(elements: EditorElement[], over: Record<string, unknown> = {}) {
  return {
    elements,
    selectedCid: null,
    issueCids: new Set<string>(),
    catalogNames: {},
    readOnly: false,
    onSelect: vi.fn(),
    onAddType: vi.fn(),
    onAddSection: vi.fn(),
    onDuplicate: vi.fn(),
    onRemove: vi.fn(),
    onMove: vi.fn(),
    onReorder: vi.fn(),
    onGroup: vi.fn(),
    onUngroup: vi.fn(),
    ...over,
  };
}

describe('FieldList — container grouping UI (R11)', () => {
  it('groups the bulk-selected rows into a row container', () => {
    const elements = toEditorElements([
      { type: 'text', key: 'a', uid: 'a' } as FormElement,
      { type: 'text', key: 'b', uid: 'b' } as FormElement,
    ]);
    const onGroup = vi.fn();
    wrap(<FieldList {...makeProps(elements, { onGroup })} />);

    // Select both rows via their bulk checkboxes.
    const checks = screen.getAllByRole('checkbox');
    fireEvent.click(checks[0]!);
    fireEvent.click(checks[1]!);

    // The bulk bar shows a "Group into Row" action.
    fireEvent.click(screen.getByRole('button', { name: 'Row' }));

    expect(onGroup).toHaveBeenCalledTimes(1);
    const [cids, type] = onGroup.mock.calls[0]!;
    expect(type).toBe('row');
    expect([...(cids as Set<string>)].sort()).toEqual([elements[0]!.cid, elements[1]!.cid].sort());
  });

  it('shows a container row with its child count + Ungroup, and ungroups on click', () => {
    const elements: EditorElement[] = [
      {
        cid: 'c1',
        element: {
          type: 'row',
          fields: [
            { type: 'text', key: 'a' } as FormElement,
            { type: 'text', key: 'b' } as FormElement,
          ],
        },
      },
    ];
    const onUngroup = vi.fn();
    wrap(<FieldList {...makeProps(elements, { onUngroup })} />);

    // The container renders its type label + child count.
    expect(screen.getByText('Row')).toBeInTheDocument();
    expect(screen.getByText('2 fields')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ungroup' }));
    expect(onUngroup).toHaveBeenCalledWith('c1');
  });
});
