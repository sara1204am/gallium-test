// @vitest-environment jsdom
/**
 * ServiceEditor RTL tests.
 *
 * Strategy: vi.mock the API module so no real fetches happen. Each test
 * seeds the mock to return fixture data, then renders ServiceEditor and
 * asserts UI behaviour.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ServiceEditor } from './ServiceEditor';
import { renderWithProviders } from '../__tests__/test-utils';
import { makeService, makeWorkbenchForm } from '../__tests__/test-utils';

// ─── Mock API module ──────────────────────────────────────────────────────────

vi.mock('@/lib/api/form-engine', () => ({
  listServices: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  deleteService: vi.fn(),
  listWorkbenchForms: vi.fn(),
  getServiceFormIds: vi.fn(),
  setServiceForms: vi.fn(),
  unassignFormFromService: vi.fn(),
}));

import * as api from '@/lib/api/form-engine';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PROJECT_LANGS = ['en', 'fr'];

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ServiceEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listServices).mockResolvedValue([makeService()]);
    vi.mocked(api.listWorkbenchForms).mockResolvedValue([
      makeWorkbenchForm({ id: 'wf-1', title: 'Intake Form', status: 'ready' }),
      makeWorkbenchForm({ id: 'wf-2', title: 'Closing Report', status: 'ready' }),
    ]);
    vi.mocked(api.getServiceFormIds).mockResolvedValue(['wf-1']);
    vi.mocked(api.createService).mockResolvedValue(
      makeService({ id: 'svc-new', name: 'New Service' }),
    );
    vi.mocked(api.updateService).mockResolvedValue(makeService());
    vi.mocked(api.deleteService).mockResolvedValue(undefined);
    vi.mocked(api.setServiceForms).mockResolvedValue(undefined);
    vi.mocked(api.unassignFormFromService).mockResolvedValue(undefined);
  });

  it('shows the loading state while fetching services', () => {
    vi.mocked(api.listServices).mockReturnValue(new Promise(() => {}));
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders the service list after data loads', async () => {
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() =>
      expect(screen.getByText('Intake & Referral')).toBeInTheDocument(),
    );
  });

  it('shows the "select service" prompt when nothing is selected', async () => {
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    expect(screen.getByText(/select/i)).toBeInTheDocument();
  });

  it('shows the service detail panel after clicking a service', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByText('Intake & Referral'));
    // Detail panel shows the service name as heading
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Intake & Referral/ })).toBeInTheDocument(),
    );
  });

  it('shows assigned form in the matrix after selecting a service', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByText('Intake & Referral'));
    // wf-1 is in assignedFormIds
    await waitFor(() =>
      expect(screen.getByText('Intake Form')).toBeInTheDocument(),
    );
  });

  it('opens the create dialog when "New Service" is clicked', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByRole('button', { name: /new service/i }));
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toBeInTheDocument(),
    );
  });

  it('shows service branding strip when color and tabLabel are set', async () => {
    vi.mocked(api.listServices).mockResolvedValue([
      makeService({ color: '#16a34a', tabLabel: 'Intake' }),
    ]);
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByText('Intake & Referral'));
    await waitFor(() =>
      expect(screen.getByText('Intake')).toBeInTheDocument(),
    );
  });

  it('shows edit and delete buttons in the service detail', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByText('Intake & Referral'));
    await waitFor(() => screen.getByRole('heading', { name: /Intake & Referral/ }));
    expect(screen.getByRole('button', { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument();
  });

  it('shows an error state when the fetch fails', async () => {
    vi.mocked(api.listServices).mockRejectedValue(new Error('network error'));
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() =>
      expect(screen.getByText(/failed|error/i)).toBeInTheDocument(),
    );
  });

  it('shows the empty services state when list is empty', async () => {
    vi.mocked(api.listServices).mockResolvedValue([]);
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() =>
      expect(screen.getByText(/no services/i)).toBeInTheDocument(),
    );
  });

  it('filters to show only ready/approved forms in the assign picker', async () => {
    vi.mocked(api.listWorkbenchForms).mockResolvedValue([
      makeWorkbenchForm({ id: 'wf-2', title: 'Closing Report', status: 'ready' }),
      makeWorkbenchForm({ id: 'wf-3', title: 'Draft Form', status: 'uploaded' }),
    ]);
    vi.mocked(api.getServiceFormIds).mockResolvedValue([]);
    const user = userEvent.setup();
    renderWithProviders(
      <ServiceEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Intake & Referral'));
    await user.click(screen.getByText('Intake & Referral'));
    await waitFor(() => screen.getByRole('button', { name: /assign forms/i }));
    await user.click(screen.getByRole('button', { name: /assign forms/i }));
    // Only 'ready' form should appear in picker
    expect(screen.getByText('Closing Report')).toBeInTheDocument();
    expect(screen.queryByText('Draft Form')).not.toBeInTheDocument();
  });
});
