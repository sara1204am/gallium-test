// @vitest-environment jsdom
//
// Form Engine — Field detail · Style tab RTL test.
//
// Asserts the segmented controls (label weight, case), the color swatch
// buttons, and that toggling the Bold weight segment patches the field's
// additive `style.labelWeight`. Under `dir="rtl"`.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import type { LeafField } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { StyleTab } from './StyleTab';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRtl(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale="ar"
        messages={enMessages as AbstractIntlMessages}
      >
        <div dir="rtl">{children}</div>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const FIELD: LeafField = {
  type: 'text',
  key: 'name',
  label: 'Name',
  uid: 'aaaaaaaa',
};

function setup(props: Partial<React.ComponentProps<typeof StyleTab>> = {}) {
  const onChange = vi.fn();
  renderRtl(
    <StyleTab field={FIELD} readOnly={false} onChange={onChange} {...props} />,
  );
  return { onChange };
}

describe('StyleTab', () => {
  it('renders the live preview + segmented controls + color swatches', () => {
    setup();
    expect(screen.getByText('Live preview')).toBeInTheDocument();
    expect(screen.getByText('Label weight')).toBeInTheDocument();
    expect(screen.getByText('Case')).toBeInTheDocument();
    expect(screen.getByText('Label color')).toBeInTheDocument();
    expect(screen.getByText('Label icon')).toBeInTheDocument();
    // All three weight options render.
    expect(screen.getByText('Regular')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText('Bold')).toBeInTheDocument();
  });

  it('patches LeafField.style.labelWeight on segment click', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByText('Bold'));
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next?.style?.labelWeight).toBe('bold');
  });

  it('toggles labelIcon when a suggested icon chip is clicked', () => {
    const { onChange } = setup();
    // The icon chips render as PrimeReact Buttons with aria-label = icon name.
    const userIconBtn = screen.getByRole('button', { name: 'user' });
    fireEvent.click(userIconBtn);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next?.style?.labelIcon).toBe('user');
  });
});
