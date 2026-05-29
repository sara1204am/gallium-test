// @vitest-environment jsdom
/**
 * `<FormPageShell>` RTL tests (MF-1, Modal Forms).
 *
 * Strategy: mock `next/navigation` and `next/link`; render the shell inside
 * `NextIntlClientProvider` and assert:
 * 1. The breadcrumb and title render correctly.
 * 2. The list link is rendered.
 * 3. `onDone` from the render-prop calls `router.push(listHref)` + `router.refresh()`.
 * 4. The form body content is rendered inside the page shell.
 * 5. While the body reports dirty, a `beforeunload` listener is attached
 *    (proves the `useUnsavedChangesGuard` wiring).
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh, back: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: ReactNode;
  }) => <a href={href}>{children}</a>,
}));

import { FormPageShell } from './FormPageShell';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
});

function renderWithIntl(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('FormPageShell', () => {
  it('renders the page title and breadcrumb labels', () => {
    renderWithIntl(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/admin/offices"
        title="Add office"
      >
        {() => <p>form content</p>}
      </FormPageShell>,
    );

    expect(screen.getByRole('heading', { name: 'Add office' })).toBeInTheDocument();
    expect(screen.getByText('Gallium')).toBeInTheDocument();
    expect(screen.getByText('Offices')).toBeInTheDocument();
    expect(screen.getByText('Add office', { selector: 'h1' })).toBeInTheDocument();
  });

  it('renders a breadcrumb link to the list', () => {
    renderWithIntl(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/admin/offices"
        title="Add office"
      >
        {() => null}
      </FormPageShell>,
    );

    const officesLink = screen.getByRole('link', { name: 'Offices' });
    expect(officesLink).toHaveAttribute('href', '/admin/offices');
  });

  it('renders the form body (children render prop)', () => {
    renderWithIntl(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/admin/offices"
        title="Add office"
      >
        {() => <input aria-label="Office code" />}
      </FormPageShell>,
    );

    expect(screen.getByLabelText('Office code')).toBeInTheDocument();
  });

  it('onDone calls router.push(listHref) and router.refresh()', async () => {
    let capturedOnDone: (() => void) | null = null;

    renderWithIntl(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/admin/offices"
        title="Add office"
      >
        {({ onDone }) => {
          capturedOnDone = onDone;
          return <p>body</p>;
        }}
      </FormPageShell>,
    );

    expect(capturedOnDone).not.toBeNull();
    capturedOnDone!();

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith('/admin/offices');
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it('attaches a beforeunload listener while the body is dirty', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');

    let capturedOnDirtyChange: ((dirty: boolean) => void) | null = null;

    renderWithIntl(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/admin/offices"
        title="Add office"
      >
        {({ onDirtyChange }) => {
          capturedOnDirtyChange = onDirtyChange;
          return <p>body</p>;
        }}
      </FormPageShell>,
    );

    // No listener while clean.
    expect(add.mock.calls.some(([type]) => type === 'beforeunload')).toBe(false);

    act(() => {
      capturedOnDirtyChange!(true);
    });

    expect(add.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    // Cleaning up flips dirty → false; listener detaches.
    act(() => {
      capturedOnDirtyChange!(false);
    });
    expect(remove.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    add.mockRestore();
    remove.mockRestore();
  });
});
