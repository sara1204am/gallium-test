// @vitest-environment jsdom
//
// FE-5 — RTL tests for the field-detail panel.

import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  FormEngineCatalog,
  LeafField,
  SectionSentinel,
  TableColumnDef,
} from '@ga10/shared';
import { FieldDetailPanel } from './FieldDetailPanel';
import { emptyQaBlock } from './qa-coverage';
import { renderWithProviders } from '../__tests__/test-utils';

const LANGUAGES = ['en', 'fr'];

const CATALOGS: FormEngineCatalog[] = [
  {
    id: 'cat-1',
    projectId: 'proj-1',
    componentId: 'cmp-1',
    name: 'Countries',
    description: '',
    uid: '11112222',
    options: [],
    aliases: ['countries'],
    editable: true,
    title: null,
    note: null,
    createdAt: '2026-05-15T00:00:00.000Z',
    updatedAt: '2026-05-15T00:00:00.000Z',
  },
];

const TEXT_FIELD: LeafField = {
  type: 'text',
  key: 'first_name',
  uid: 'a1b2c3d4',
  label: 'forms.first_name',
  validators: { required: true },
};

function noop() {
  /* intentionally empty */
}

describe('FieldDetailPanel', () => {
  it('shows the empty state when no element is selected', () => {
    renderWithProviders(
      <FieldDetailPanel
        element={null}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set()}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    expect(
      screen.getByText('Select a field to edit its details.'),
    ).toBeInTheDocument();
  });

  it('renders the three tabs for a leaf field', () => {
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Basics' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Validation' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'QA coverage' })).toBeInTheDocument();
  });

  it('emits a rebuilt leaf field when the key changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={onChange}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    const keyInput = screen.getByLabelText('Field key');
    await user.clear(keyInput);
    await user.type(keyInput, 'given_name');
    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls.at(-1)?.[0] as LeafField;
    expect(last.key).toBe('given_name');
  });

  it('locks the key input when the field existed at load time', () => {
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    expect(screen.getByLabelText('Field key')).toBeDisabled();
  });

  it('shows a validation error for an invalid key', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    const keyInput = screen.getByLabelText('Field key');
    await user.clear(keyInput);
    await user.type(keyInput, 'Bad Key');
    expect(
      await screen.findByText(/lowercase letters, digits and underscores/i),
    ).toBeInTheDocument();
  });

  it('renders the validation tab with the required toggle and expression inputs', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    await user.click(screen.getByRole('tab', { name: 'Validation' }));
    expect(screen.getByLabelText('Required')).toBeInTheDocument();
    expect(screen.getByLabelText('Constraint expression')).toBeInTheDocument();
    expect(screen.getByLabelText('Relevance (skip logic)')).toBeInTheDocument();
  });

  it('flags an invalid constraint expression inline', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    await user.click(screen.getByRole('tab', { name: 'Validation' }));
    const constraint = screen.getByLabelText('Constraint expression');
    await user.type(constraint, '${first_name} == 1');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Use "="/);
  });

  it('renders the QA coverage tab with MUST/SHOULD/NICE progress bars', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    await user.click(screen.getByRole('tab', { name: 'QA coverage' }));
    // One labelled progress bar per tier.
    expect(
      screen.getByLabelText('Must coverage: 0%'),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Should coverage: 0%'),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Nice coverage: 0%'),
    ).toBeInTheDocument();
  });

  it('declares a QA slot as "none" via the decide flow', async () => {
    const user = userEvent.setup();
    const onChangeQa = vi.fn();
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={noop}
        onChangeQa={onChangeQa}
      />,
    );
    await user.click(screen.getByRole('tab', { name: 'QA coverage' }));
    const decideBtn = screen.getByTestId('fe-qa-decide-must-maxLength');
    await user.click(decideBtn);
    // Three buttons appear: Save / None / Auto — pick "None".
    await user.click(screen.getByRole('button', { name: 'None' }));
    expect(onChangeQa).toHaveBeenCalled();
    const next = onChangeQa.mock.calls.at(-1)?.[0];
    expect(next.must.maxLength).toBe('none');
  });

  it('renders the linked-column dropdown and emits linkedColumnKey on select', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const columns: TableColumnDef[] = [
      { id: 'col-1', name: 'Age', type: 'number', linkedFieldKeys: [] },
      { id: 'col-2', name: 'Region', type: 'text', linkedFieldKeys: [] },
    ];
    renderWithProviders(
      <FieldDetailPanel
        element={TEXT_FIELD}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        columns={columns}
        knownFields={new Set(['first_name'])}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={onChange}
        onChangeSection={noop}
        onChangeQa={noop}
      />,
    );
    // The dropdown's accessible label is "Linked column" — that returns the
    // hidden input; the visible trigger is its closest `.p-dropdown` wrapper.
    const hiddenInput = screen.getByLabelText('Linked column');
    expect(hiddenInput).toBeInTheDocument();
    const trigger = hiddenInput.closest('.p-dropdown') as HTMLElement | null;
    expect(trigger).not.toBeNull();
    await user.click(trigger!);
    await user.click(await screen.findByText('Age'));
    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls.at(-1)?.[0] as LeafField;
    expect(last.linkedColumnKey).toBe('col-1');
  });

  it('edits a section sentinel heading', async () => {
    const user = userEvent.setup();
    const onChangeSection = vi.fn();
    const section: SectionSentinel = {
      type: 'title',
      text: 'forms.section.identity',
      style: 'section',
    };
    renderWithProviders(
      <FieldDetailPanel
        element={section}
        languages={LANGUAGES}
        catalogs={CATALOGS}
        knownFields={new Set()}
        qa={emptyQaBlock()}
        keyLocked={false}
        onChange={noop}
        onChangeSection={onChangeSection}
        onChangeQa={noop}
      />,
    );
    expect(screen.getByText('Section detail')).toBeInTheDocument();
    const enInput = within(screen.getByText('Section heading').closest('fieldset') as HTMLElement)
      .getAllByRole('textbox')[0] as HTMLElement;
    await user.type(enInput, '!');
    expect(onChangeSection).toHaveBeenCalled();
  });
});
