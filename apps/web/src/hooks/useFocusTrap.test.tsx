// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { useRef } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { useFocusTrap } from './useFocusTrap';

function Harness({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active);
  return (
    <div>
      <button type="button" id="outside">
        outside
      </button>
      <div ref={ref} tabIndex={-1} data-testid="modal">
        <button type="button" id="a">
          A
        </button>
        <button type="button" id="b">
          B
        </button>
      </div>
    </div>
  );
}

afterEach(() => cleanup());

describe('useFocusTrap', () => {
  it('moves focus into the container on activate and restores it on deactivate', () => {
    const { rerender } = render(<Harness active={false} />);
    const outside = document.getElementById('outside') as HTMLButtonElement;
    outside.focus();
    expect(document.activeElement).toBe(outside);

    rerender(<Harness active={true} />);
    // initial focus moved to the first focusable inside the container
    expect(document.getElementById('a')).toBe(document.activeElement);

    rerender(<Harness active={false} />);
    // focus restored to the previously-focused element
    expect(document.activeElement).toBe(outside);
  });
});
