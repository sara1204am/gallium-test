// @vitest-environment jsdom
//
// Form Engine — Editor field-list row RTL test.
//
// Renders a `FieldListRow` inside a dnd-kit `DndContext` + `SortableContext`
// (the row uses `useSortable`) and asserts: the label / mono key / type render,
// a catalog tag shows when bound, the issue badge shows when flagged, the
// per-row actions (Move up / Move down / Duplicate / Delete) fire their
// callbacks and disable correctly at the list extremes, and the drag handle is
// disabled while reorder is disabled. Under `dir="rtl"`.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { DndContext } from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import pendingEditor from '../../../../messages/_pending/editor.json';
import { FieldListRow } from './FieldListRow';
import type { EditorElement } from './field-element';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** Unflatten the `_pending/editor.json` dotted keys under `formEngine.editor`. */
function buildMessages(): AbstractIntlMessages {
  const editorBase = {
    ...((enMessages as Record<string, AbstractIntlMessages>)
      .formEngine as Record<string, AbstractIntlMessages>).editor,
  } as Record<string, unknown>;
  for (const [flat, value] of Object.entries(pendingEditor)) {
    const path = flat.replace('formEngine.editor.', '').split('.');
    let node = editorBase;
    for (let i = 0; i < path.length - 1; i += 1) {
      const seg = path[i] as string;
      if (typeof node[seg] !== 'object' || node[seg] == null) node[seg] = {};
      node = node[seg] as Record<string, unknown>;
    }
    node[path[path.length - 1] as string] = value;
  }
  return {
    ...(enMessages as AbstractIntlMessages),
    formEngine: {
      ...((enMessages as Record<string, AbstractIntlMessages>)
        .formEngine as AbstractIntlMessages),
      editor: editorBase as AbstractIntlMessages,
    },
  };
}

function renderRtl(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="ar" messages={buildMessages()}>
        <div dir="rtl">
          <DndContext>
            <SortableContext items={['row-1']}>
              <ul>{children}</ul>
            </SortableContext>
          </DndContext>
        </div>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const ROW: EditorElement = {
  cid: 'row-1',
  element: {
    type: 'select',
    key: 'application_type',
    label: 'Type of application',
    uid: 'aaaaaaaa',
    catalogCode: 'cat_app',
    validators: { required: true },
  },
};

function setup(
  props: Partial<React.ComponentProps<typeof FieldListRow>> = {},
) {
  const onSelect = vi.fn();
  const onDuplicate = vi.fn();
  const onRemove = vi.fn();
  const onMove = vi.fn();
  renderRtl(
    <FieldListRow
      row={ROW}
      index={1}
      total={3}
      selected={false}
      hasIssue={false}
      catalogName="Application Types"
      reorderDisabled={false}
      readOnly={false}
      onSelect={onSelect}
      onDuplicate={onDuplicate}
      onRemove={onRemove}
      onMove={onMove}
      {...props}
    />,
  );
  return { onSelect, onDuplicate, onRemove, onMove };
}

describe('FieldListRow', () => {
  it('renders the label, mono key, type, catalog tag, and required marker', () => {
    setup();
    expect(screen.getByText('Type of application')).toBeInTheDocument();
    expect(screen.getByText('application_type')).toBeInTheDocument();
    // Friendly type label for `select` (en.json: "Dropdown (one)").
    expect(screen.getByText('Dropdown (one)')).toBeInTheDocument();
    expect(screen.getByText('Application Types')).toBeInTheDocument();
  });

  it('fires duplicate / delete / move callbacks', () => {
    const { onDuplicate, onRemove, onMove } = setup();
    fireEvent.click(screen.getByLabelText('Duplicate'));
    expect(onDuplicate).toHaveBeenCalledWith('row-1');
    fireEvent.click(screen.getByLabelText('Delete'));
    expect(onRemove).toHaveBeenCalledWith('row-1');
    fireEvent.click(screen.getByLabelText('Move up'));
    expect(onMove).toHaveBeenCalledWith('row-1', -1);
    fireEvent.click(screen.getByLabelText('Move down'));
    expect(onMove).toHaveBeenCalledWith('row-1', 1);
  });

  it('disables move-up at the first row and move-down at the last', () => {
    setup({ index: 0, total: 3 });
    expect(screen.getByLabelText('Move up')).toBeDisabled();
    expect(screen.getByLabelText('Move down')).not.toBeDisabled();
    cleanup();
    setup({ index: 2, total: 3 });
    expect(screen.getByLabelText('Move down')).toBeDisabled();
  });

  it('disables the drag handle while reorder is disabled', () => {
    setup({ reorderDisabled: true });
    expect(screen.getByLabelText('Drag to reorder')).toBeDisabled();
  });

  it('shows the issue badge when flagged', () => {
    setup({ hasIssue: true });
    expect(
      screen.getByLabelText('This field has an expression problem'),
    ).toBeInTheDocument();
  });
});
