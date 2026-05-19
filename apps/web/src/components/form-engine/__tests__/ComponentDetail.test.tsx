// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { ComponentDetail } from '../workbench/ComponentDetail';
import {
  makeComponent,
  makeService,
  renderWithProviders,
} from './test-utils';

describe('ComponentDetail', () => {
  it('renders the component header and description', () => {
    renderWithProviders(
      <ComponentDetail
        component={makeComponent()}
        services={[]}
        formCount={3}
      />,
    );
    expect(screen.getByText('Beneficiaries')).toBeInTheDocument();
    expect(
      screen.getByText('Forms for beneficiary case management'),
    ).toBeInTheDocument();
  });

  it('lists the common fields', () => {
    renderWithProviders(
      <ComponentDetail component={makeComponent()} services={[]} />,
    );
    expect(screen.getByText('case_id')).toBeInTheDocument();
    expect(screen.getByText('child_name')).toBeInTheDocument();
  });

  it('lists services with a link into the FE-6 service editor', () => {
    renderWithProviders(
      <ComponentDetail
        component={makeComponent()}
        services={[makeService()]}
      />,
    );
    const link = screen.getByRole('link', { name: /Intake & Referral/ });
    expect(link).toHaveAttribute(
      'href',
      '/admin/form-engine/services?serviceId=svc-1',
    );
  });

  it('shows the active badge when the component is active', () => {
    renderWithProviders(
      <ComponentDetail
        component={makeComponent()}
        services={[]}
        isActive
      />,
    );
    expect(screen.getByTestId('fe-active-badge')).toBeInTheDocument();
  });

  it('shows the empty state when there are no services', () => {
    renderWithProviders(
      <ComponentDetail component={makeComponent()} services={[]} />,
    );
    expect(screen.getByText(/No services in this component/)).toBeInTheDocument();
  });
});
