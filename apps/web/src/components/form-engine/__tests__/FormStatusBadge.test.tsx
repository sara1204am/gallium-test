// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import type { WorkbenchFormStatus } from '@ga10/shared';
import { FormStatusBadge } from '../workbench/FormStatusBadge';
import { renderWithProviders } from './test-utils';

describe('FormStatusBadge', () => {
  const cases: [WorkbenchFormStatus, string][] = [
    ['uploaded', 'Uploaded'],
    ['analyzing', 'Analyzing'],
    ['analyzed', 'Analyzed'],
    ['ready', 'Ready'],
    ['approved', 'Approved'],
  ];

  it.each(cases)('renders the %s status with its label', (status, label) => {
    renderWithProviders(<FormStatusBadge status={status} />);
    const badge = screen.getByTestId('fe-status-badge');
    expect(badge).toHaveTextContent(label);
    expect(badge).toHaveAttribute('data-status', status);
  });

  it('marks the analyzing badge as the active in-progress state', () => {
    renderWithProviders(<FormStatusBadge status="analyzing" />);
    expect(screen.getByTestId('fe-status-badge')).toHaveAttribute(
      'data-status',
      'analyzing',
    );
  });
});
