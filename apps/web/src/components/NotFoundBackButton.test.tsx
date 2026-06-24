// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotFoundBackButton } from './NotFoundBackButton';

const { back, push } = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back, push }),
}));

function setHistoryLength(value: number) {
  Object.defineProperty(window.history, 'length', { configurable: true, value });
}

afterEach(() => {
  cleanup();
  back.mockReset();
  push.mockReset();
});

describe('NotFoundBackButton', () => {
  it('navigates back when there is a history entry to return to', async () => {
    setHistoryLength(2);
    render(<NotFoundBackButton label="Go back" />);
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('falls back to the home route when the 404 is the only history entry', async () => {
    setHistoryLength(1);
    render(<NotFoundBackButton label="Go back" />);
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(push).toHaveBeenCalledWith('/');
    expect(back).not.toHaveBeenCalled();
  });
});
