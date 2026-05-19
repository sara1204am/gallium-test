// @vitest-environment jsdom
/**
 * `<FormPageShell>` RTL tests (MF-1, Modal Forms).
 *
 * Strategy: mock `next/navigation` and `next/link`; render the shell and assert:
 * 1. The breadcrumb and title render correctly.
 * 2. The list link is rendered.
 * 3. `onDone` from the render-prop calls `router.push(listHref)` + `router.refresh()`.
 * 4. The form body content is rendered inside the page shell.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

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

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('FormPageShell', () => {
  it('renders the page title and breadcrumb labels', () => {
    render(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/offices"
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
    render(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/offices"
        title="Add office"
      >
        {() => null}
      </FormPageShell>,
    );

    const officesLink = screen.getByRole('link', { name: 'Offices' });
    expect(officesLink).toHaveAttribute('href', '/offices');
  });

  it('renders the form body (children render prop)', () => {
    render(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/offices"
        title="Add office"
      >
        {() => <input aria-label="Office code" />}
      </FormPageShell>,
    );

    expect(screen.getByLabelText('Office code')).toBeInTheDocument();
  });

  it('onDone calls router.push(listHref) and router.refresh()', async () => {
    let capturedOnDone: (() => void) | null = null;

    render(
      <FormPageShell
        rootLabel="Gallium"
        listLabel="Offices"
        listHref="/offices"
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
      expect(push).toHaveBeenCalledWith('/offices');
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });
});
