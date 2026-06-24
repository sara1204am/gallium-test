// @vitest-environment jsdom
/**
 * `<InsightsScaffold />` — the shared Insights layout shell.
 *
 * The scaffold owns the scroll boundary below the pinned page header:
 *  1. Children render inside the free-flow `.ins-scroll` region by default.
 *  2. `scroll={false}` swaps the scroll region for the `.ins-fill` region
 *     (used by table-first reports whose table owns its own scroll).
 *  3. `controls` render in a docked `.ins-controls` slot; the slot is omitted
 *     entirely when no controls are passed (no empty docked bar).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { InsightsScaffold } from './insights-scaffold';

describe('InsightsScaffold', () => {
  afterEach(() => cleanup());

  it('renders children inside the scrolling region by default', () => {
    const { container } = render(
      <InsightsScaffold>
        <p>body content</p>
      </InsightsScaffold>,
    );
    const scaffold = container.querySelector('.ins-scaffold');
    const scroll = container.querySelector('.ins-scroll');
    expect(scaffold).not.toBeNull();
    expect(scroll).not.toBeNull();
    expect(container.querySelector('.ins-fill')).toBeNull();
    // Content lives inside the scroll region, not the scaffold root directly.
    expect(scroll?.contains(screen.getByText('body content'))).toBe(true);
  });

  it('uses the fill region (no overflow) when scroll={false}', () => {
    const { container } = render(
      <InsightsScaffold scroll={false}>
        <p>table</p>
      </InsightsScaffold>,
    );
    expect(container.querySelector('.ins-fill')).not.toBeNull();
    expect(container.querySelector('.ins-scroll')).toBeNull();
  });

  it('docks controls in a dedicated slot when provided', () => {
    const { container } = render(
      <InsightsScaffold controls={<button type="button">picker</button>}>
        <p>body</p>
      </InsightsScaffold>,
    );
    const controls = container.querySelector('.ins-controls');
    expect(controls).not.toBeNull();
    expect(controls?.contains(screen.getByRole('button', { name: 'picker' }))).toBe(true);
  });

  it('omits the controls slot entirely when no controls are passed', () => {
    const { container } = render(
      <InsightsScaffold>
        <p>body</p>
      </InsightsScaffold>,
    );
    expect(container.querySelector('.ins-controls')).toBeNull();
  });
});
