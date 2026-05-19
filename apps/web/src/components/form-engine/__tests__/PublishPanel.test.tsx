// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublishPanel } from '../workbench/PublishPanel';
import { renderWithProviders } from './test-utils';

// PublishPanel → usePublishPackage → publishPackage() → call() → fetch().
// Stubbing `fetch` exercises the whole client chain without a server.

const PUBLISH_RESULT = {
  packageVersion: '0.4.2',
  formsApplied: 3,
  servicesApplied: 1,
  catalogsApplied: 2,
  renames: [],
  translationsWritten: 42,
  expressionIssues: [],
};

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('PublishPanel', () => {
  it('renders the publish action in its idle state', () => {
    renderWithProviders(<PublishPanel />);
    expect(screen.getByTestId('fe-publish-panel')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Publish to runtime' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('fe-publish-confirm')).not.toBeInTheDocument();
  });

  it('asks for confirmation before publishing', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PublishPanel />);

    await user.click(
      screen.getByRole('button', { name: 'Publish to runtime' }),
    );

    expect(screen.getByTestId('fe-publish-confirm')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirm publish' }),
    ).toBeInTheDocument();
    // No network call until the user confirms.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancelling dismisses the confirmation without publishing', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PublishPanel />);

    await user.click(
      screen.getByRole('button', { name: 'Publish to runtime' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByTestId('fe-publish-confirm')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('publishes on confirm and shows the result summary', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(PUBLISH_RESULT));
    const user = userEvent.setup();
    renderWithProviders(<PublishPanel />);

    await user.click(
      screen.getByRole('button', { name: 'Publish to runtime' }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirm publish' }));

    const result = await screen.findByTestId('fe-publish-result');
    expect(result).toBeInTheDocument();
    expect(screen.getByText('Published successfully')).toBeInTheDocument();
    expect(screen.getByText(/0\.4\.2/)).toBeInTheDocument();
    // formsApplied = 3, translationsWritten = 42 — rendered as stat values.
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();

    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall?.[0]).toBe('/api/form-engine/publish');
    expect(firstCall?.[1]?.method).toBe('POST');
  });

  it('surfaces an API error when the publish call fails', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 'forbidden' } }, 403),
    );
    const user = userEvent.setup();
    renderWithProviders(<PublishPanel />);

    await user.click(
      screen.getByRole('button', { name: 'Publish to runtime' }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirm publish' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Could not publish \(error: forbidden\)/),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('fe-publish-result')).not.toBeInTheDocument();
  });
});
