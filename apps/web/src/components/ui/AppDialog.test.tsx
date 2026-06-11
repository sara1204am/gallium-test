// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AppDialog } from './AppDialog';

afterEach(() => {
  cleanup();
});

describe('AppDialog', () => {
  it('renders children when visible', () => {
    render(
      <AppDialog visible header="Test header" onHide={() => {}}>
        <p>Hello world</p>
      </AppDialog>,
    );
    expect(screen.getByText('Hello world')).toBeInTheDocument();
  });

  it('does not pass draggable/resizable when closable is false (D6)', () => {
    render(
      <AppDialog visible closable={false} header="Locked" onHide={() => {}}>
        <p>Content</p>
      </AppDialog>,
    );
    const root = document.querySelector('.p-dialog');
    const mask = document.querySelector('.p-dialog-mask');
    expect(root).toBeTruthy();
    // PrimeReact applies `p-dialog-draggable` / `p-dialog-resizable` on the
    // mask element. When AppDialog disables them (D6), the mask must not
    // carry those classes.
    expect(mask).toBeTruthy();
    expect(mask).not.toHaveClass('p-dialog-draggable');
    expect(mask).not.toHaveClass('p-dialog-resizable');
  });

  it('passes draggable/resizable to PrimeReact by default (closable true)', () => {
    render(
      <AppDialog visible header="Default" onHide={() => {}}>
        <p>Content</p>
      </AppDialog>,
    );
    const mask = document.querySelector('.p-dialog-mask');
    expect(mask).toBeTruthy();
    expect(mask).toHaveClass('p-dialog-draggable');
    expect(mask).toHaveClass('p-dialog-resizable');
  });
});
