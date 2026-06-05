// @vitest-environment jsdom
//
// CONFL-002 — <SyncConflictCard />.
//
// `pnpm --filter @ga10/web test conflict-ui` matches this file. Covers the
// 3-way diff render, the per-field pickers (keep server / overwrite), and the
// Merge flow: edit per-field, then Apply enqueues a 'merged' value.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { type GroupedConflict, SyncConflictCard } from './SyncConflictCard';
import en from '../../messages/en.json';

const conflict: GroupedConflict = {
  entityType: 'beneficiary',
  entityId: 'b1234567890',
  fields: [
    {
      id: 'c1',
      opId: 'op1',
      field: 'name',
      baseValue: 'Ann',
      currentValue: 'Anna',
      proposedValue: 'Annie',
      detectedAt: '2026-06-01T00:00:00Z',
      resolvedAt: null,
    },
    {
      id: 'c2',
      opId: 'op2',
      field: 'age',
      baseValue: 30,
      currentValue: 31,
      proposedValue: 32,
      detectedAt: '2026-06-01T00:00:00Z',
      resolvedAt: null,
    },
  ],
};

function first<T>(arr: T[]): T {
  const v = arr[0];
  if (v === undefined) throw new Error('expected at least one element');
  return v;
}

function renderCard(onResolve = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SyncConflictCard conflict={conflict} busyId={null} onResolve={onResolve} />
    </NextIntlClientProvider>,
  );
  return onResolve;
}

afterEach(() => cleanup());

describe('SyncConflictCard (CONFL-002)', () => {
  it('renders a 3-way diff (Base / Server / Yours) for each conflicting field', () => {
    renderCard();
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Anna')).toBeTruthy();
    expect(screen.getByText('Annie')).toBeTruthy();
    // Both fields are listed.
    expect(screen.getByText('name')).toBeTruthy();
    expect(screen.getByText('age')).toBeTruthy();
  });

  it('keep-server resolves with kept_current and no value', async () => {
    const onResolve = renderCard();
    const user = userEvent.setup();
    // First field's "Keep this" button.
    const keepButtons = screen.getAllByRole('button', { name: en.dashboardPages.sync.keepServer });
    await user.click(first(keepButtons));
    expect(onResolve).toHaveBeenCalledWith(conflict.fields[0], 'kept_current');
  });

  it('overwrite resolves with accepted_proposed and the proposed value', async () => {
    const onResolve = renderCard();
    const user = userEvent.setup();
    const overwriteButtons = screen.getAllByRole('button', {
      name: en.dashboardPages.sync.overwrite,
    });
    await user.click(first(overwriteButtons));
    expect(onResolve).toHaveBeenCalledWith(conflict.fields[0], 'accepted_proposed', 'Annie');
  });

  it('merge lets the user edit a field then Apply enqueues a merged value', async () => {
    const onResolve = renderCard();
    const user = userEvent.setup();
    const mergeButtons = screen.getAllByRole('button', { name: en.dashboardPages.sync.merge });
    await user.click(first(mergeButtons));

    const editor = screen.getByLabelText(`name ${en.dashboardPages.sync.merge}`);
    await user.clear(editor);
    await user.type(editor, 'Annabelle');

    await user.click(screen.getByRole('button', { name: en.dashboardPages.sync.apply }));
    expect(onResolve).toHaveBeenCalledWith(conflict.fields[0], 'merged', 'Annabelle');
  });

  it('exposes an accessible per-entity region label', () => {
    renderCard();
    const region = screen.getByLabelText('Conflict for beneficiary #b1234567');
    expect(within(region).getByText('beneficiary')).toBeTruthy();
  });
});
