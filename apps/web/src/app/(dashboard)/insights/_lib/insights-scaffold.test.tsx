// @vitest-environment jsdom
/**
 * `<InsightsScaffold />` — the shared Insights layout shell.
 *
 * The scaffold owns the boundary below the pinned page header: a top bar
 * (optional controls on the left + an always-present Print/PDF button) over a
 * scroll/fill region.
 *  1. Children render inside the free-flow `.ins-scroll` region by default.
 *  2. `scroll={false}` swaps the scroll region for the `.ins-fill` region
 *     (used by table-first reports whose table owns its own scroll).
 *  3. The top bar (`.ins-controls`, `no-print`) is always rendered and holds a
 *     Print/PDF button; `controls` dock on its left (`.ins-controls-left`).
 */
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import { InsightsScaffold } from './insights-scaffold';

// The scaffold's Print button reads `insights.common.print` via next-intl.
const messages = { insights: { common: { print: 'Print / PDF' } } };

function renderScaffold(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('InsightsScaffold', () => {
  afterEach(() => cleanup());

  it('renders children inside the scrolling region by default', () => {
    const { container } = renderScaffold(
      <InsightsScaffold>
        <p>body content</p>
      </InsightsScaffold>,
    );
    expect(container.querySelector('.ins-scaffold')).not.toBeNull();
    const scroll = container.querySelector('.ins-scroll');
    expect(scroll).not.toBeNull();
    expect(container.querySelector('.ins-fill')).toBeNull();
    // Content lives inside the scroll region, not the scaffold root directly.
    expect(scroll?.contains(screen.getByText('body content'))).toBe(true);
  });

  it('uses the fill region (no overflow) when scroll={false}', () => {
    const { container } = renderScaffold(
      <InsightsScaffold scroll={false}>
        <p>table</p>
      </InsightsScaffold>,
    );
    expect(container.querySelector('.ins-fill')).not.toBeNull();
    expect(container.querySelector('.ins-scroll')).toBeNull();
  });

  it('always renders a non-printing top bar with a Print button', () => {
    const { container } = renderScaffold(
      <InsightsScaffold>
        <p>body</p>
      </InsightsScaffold>,
    );
    const bar = container.querySelector('.ins-controls');
    expect(bar).not.toBeNull();
    expect(bar?.classList.contains('no-print')).toBe(true);
    expect(container.querySelector('.ins-print-btn')).not.toBeNull();
    expect(screen.getByRole('button', { name: /print/i })).not.toBeNull();
  });

  it('docks provided controls on the left of the bar', () => {
    const { container } = renderScaffold(
      <InsightsScaffold controls={<button type="button">picker</button>}>
        <p>body</p>
      </InsightsScaffold>,
    );
    const left = container.querySelector('.ins-controls-left');
    expect(left).not.toBeNull();
    expect(left?.contains(screen.getByRole('button', { name: 'picker' }))).toBe(true);
  });

  it('leaves the controls slot empty when no controls are passed', () => {
    const { container } = renderScaffold(
      <InsightsScaffold>
        <p>body</p>
      </InsightsScaffold>,
    );
    const left = container.querySelector('.ins-controls-left');
    expect(left).not.toBeNull();
    expect(left?.textContent).toBe('');
  });
});
