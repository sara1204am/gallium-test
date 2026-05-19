// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { VariableBinding } from '@ga10/shared';

import { VariablePicker } from '../VariablePicker';
import { makeVariable, renderWithIntl } from './test-utils';
import { openDropdown } from './dropdown-utils';

describe('VariablePicker', () => {
  it('renders the variable dropdown', () => {
    renderWithIntl(
      <VariablePicker
        value={null}
        onChange={() => {}}
        variables={[makeVariable()]}
      />,
    );
    expect(screen.getByText('Variable')).toBeInTheDocument();
  });

  it('emits a variable binding when a variable is picked', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn<(b: VariableBinding | null) => void>();
    const { container } = renderWithIntl(
      <VariablePicker
        value={null}
        onChange={onChange}
        variables={[
          makeVariable({ name: 'total' }),
          makeVariable({ name: 'average' }),
        ]}
      />,
    );
    await openDropdown(user, container);
    await user.click(await screen.findByText('average'));

    expect(onChange).toHaveBeenCalledWith({ variable: 'average' });
  });

  it('shows the empty message when there are no variables', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { container } = renderWithIntl(
      <VariablePicker value={null} onChange={() => {}} variables={[]} />,
    );
    await openDropdown(user, container);
    expect(
      await screen.findByText('No variables defined'),
    ).toBeInTheDocument();
  });
});
