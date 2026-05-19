// @vitest-environment jsdom
/**
 * CatalogEditor RTL tests.
 *
 * Strategy: vi.mock the API module so no real fetches happen. Each test
 * seeds the mock to return fixture data, then renders CatalogEditor and
 * asserts UI behaviour.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CatalogEditor } from './CatalogEditor';
import { renderWithProviders } from '../__tests__/test-utils';
import type { FormEngineCatalog } from '@ga10/shared';

// ─── Mock API module ──────────────────────────────────────────────────────────

vi.mock('@/lib/api/form-engine', () => ({
  listCatalogs: vi.fn(),
  createCatalog: vi.fn(),
  updateCatalog: vi.fn(),
  deleteCatalog: vi.fn(),
  translateCatalogOptions: vi.fn(),
  dedupCatalogs: vi.fn(),
}));

import * as api from '@/lib/api/form-engine';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const NOW = '2026-05-15T12:00:00.000Z';

function makeCatalog(overrides: Partial<FormEngineCatalog> = {}): FormEngineCatalog {
  return {
    id: 'cat-1',
    projectId: 'proj-1',
    componentId: null,
    name: 'gender',
    description: 'Gender identity choices',
    uid: 'a1b2c3d4',
    title: 'Gender',
    note: null,
    editable: true,
    aliases: ['gender', 'sex'],
    options: [
      { uid: 'opt-1', value: 'male', label: { en: 'Male', fr: 'Masculin' }, order: 0 },
      { uid: 'opt-2', value: 'female', label: { en: 'Female', fr: 'Féminin' }, order: 1 },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const PROJECT_LANGS = ['en', 'fr'];

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CatalogEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listCatalogs).mockResolvedValue([makeCatalog()]);
    vi.mocked(api.createCatalog).mockResolvedValue(
      makeCatalog({ id: 'cat-new', name: 'new_catalog', title: 'New Catalog' }),
    );
    vi.mocked(api.updateCatalog).mockResolvedValue(makeCatalog());
    vi.mocked(api.deleteCatalog).mockResolvedValue(undefined);
  });

  it('shows the loading state while fetching catalogs', () => {
    // Keep the promise pending so loading state stays visible
    vi.mocked(api.listCatalogs).mockReturnValue(new Promise(() => {}));
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders the catalog list after data loads', async () => {
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => expect(screen.getByText('Gender')).toBeInTheDocument());
  });

  it('shows the "select catalog" prompt when nothing is selected', async () => {
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    expect(screen.getByText(/select/i)).toBeInTheDocument();
  });

  it('shows the option editor after selecting a catalog', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    await user.click(screen.getByText('Gender'));
    // Option values should be visible in the table
    expect(screen.getByDisplayValue('male')).toBeInTheDocument();
    expect(screen.getByDisplayValue('female')).toBeInTheDocument();
  });

  it('displays multilingual labels for the active language', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    await user.click(screen.getByText('Gender'));
    // EN labels shown by default
    expect(screen.getByDisplayValue('Male')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Female')).toBeInTheDocument();
  });

  it('opens the create catalog dialog when "New Catalog" is clicked', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    await user.click(screen.getByRole('button', { name: /new catalog/i }));
    // Dialog header should appear
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toBeInTheDocument(),
    );
  });

  it('shows the locked icon for non-editable catalogs', async () => {
    vi.mocked(api.listCatalogs).mockResolvedValue([
      makeCatalog({ editable: false }),
    ]);
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    // The lock icon should appear (rendered as a span with aria-label)
    expect(screen.getByLabelText(/locked/i)).toBeInTheDocument();
  });

  it('editable filter hides locked catalogs', async () => {
    vi.mocked(api.listCatalogs).mockResolvedValue([
      makeCatalog({ id: 'cat-1', name: 'editable_cat', title: 'Editable Cat', editable: true }),
      makeCatalog({ id: 'cat-2', name: 'locked_cat', title: 'Locked Cat', editable: false }),
    ]);
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Editable Cat'));
    expect(screen.getByText('Locked Cat')).toBeInTheDocument();

    // Change filter to "editable"
    const [firstFilter] = screen.getAllByRole('combobox');
    await user.selectOptions(firstFilter!, 'editable');
    expect(screen.getByText('Editable Cat')).toBeInTheDocument();
    expect(screen.queryByText('Locked Cat')).not.toBeInTheDocument();
  });

  it('shows an error state when the fetch fails', async () => {
    vi.mocked(api.listCatalogs).mockRejectedValue(new Error('network error'));
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() =>
      expect(screen.getByText(/failed|error/i)).toBeInTheDocument(),
    );
  });

  it('shows the empty options placeholder when catalog has no options', async () => {
    vi.mocked(api.listCatalogs).mockResolvedValue([
      makeCatalog({ options: [] }),
    ]);
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    await user.click(screen.getByText('Gender'));
    expect(screen.getByText(/no options/i)).toBeInTheDocument();
  });

  it('calls updateCatalog when an option value is changed', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CatalogEditor projectLanguages={PROJECT_LANGS} />,
    );
    await waitFor(() => screen.getByText('Gender'));
    await user.click(screen.getByText('Gender'));

    const input = screen.getByDisplayValue('male');
    await user.clear(input);
    await user.type(input, 'male_updated');
    // Debounce or direct save — mutation should have been called
    await waitFor(() =>
      expect(api.updateCatalog).toHaveBeenCalled(),
    );
  });
});
