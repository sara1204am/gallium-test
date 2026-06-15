// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { createRef, type ReactElement, type ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormField } from '@ga10/shared';
import enMessages from '../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({
  useFormAutosave: () => ({
    hasDraft: false,
    restoreDraft: vi.fn().mockResolvedValue(null),
    clearDraft: vi.fn().mockResolvedValue(undefined),
    dismissDraft: vi.fn(),
  }),
}));
vi.mock('@/hooks/useAIAutoSuggest', () => ({
  useAIAutoSuggest: () => ({
    loading: false,
    error: null,
    fetchSuggestions: vi.fn().mockResolvedValue([]),
    recordSelection: vi.fn().mockResolvedValue(undefined),
  }),
}));

import { Ga10Form } from './Ga10Form';
import type { Ga10FormHandle } from './types';

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const schema: FormField[] = [{ name: 'firstName', type: 'text', label: 'First name' }];

describe('<Ga10Form> — manual (schema) path', () => {
  it('renders the schema through the single public door', () => {
    wrap(<Ga10Form schema={schema} onSubmit={vi.fn()} />);
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  it('emits live values via onChange', async () => {
    const onChange = vi.fn();
    wrap(<Ga10Form schema={schema} onSubmit={vi.fn()} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ada' } });
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ firstName: 'Ada' }),
        expect.objectContaining({ isValid: expect.any(Boolean), isDirty: expect.any(Boolean) }),
      ),
    );
  });

  it('submits via onSubmit on the built-in button', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    wrap(<Ga10Form schema={schema} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Ada' }));
  });

  it('exposes an imperative ref (getValues / submit / reset)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const ref = createRef<Ga10FormHandle>();
    wrap(<Ga10Form ref={ref} schema={schema} initialValues={{ firstName: 'Seed' }} onSubmit={onSubmit} />);

    expect(ref.current?.getValues()).toMatchObject({ firstName: 'Seed' });

    ref.current?.submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Seed' })));

    ref.current?.reset({ firstName: 'Reset' });
    await waitFor(() => expect(ref.current?.getValues()).toMatchObject({ firstName: 'Reset' }));
  });

  it('applies appearance tokens as CSS vars on a .ga10-form-scope wrapper', () => {
    const { container } = wrap(
      <Ga10Form
        schema={schema}
        onSubmit={vi.fn()}
        appearance={{ accent: 'rgb(10, 20, 30)', radius: '12px' }}
      />,
    );
    const form = container.querySelector('form.ga10-form-scope') as HTMLElement | null;
    expect(form).not.toBeNull();
    expect(form?.style.getPropertyValue('--ga10-form-accent')).toBe('rgb(10, 20, 30)');
    expect(form?.style.getPropertyValue('--ga10-form-radius')).toBe('12px');
  });
});

describe('<Ga10Form> — domId external-submit + externalErrors', () => {
  it('domId sets the form id and hides the built-in submit (host submits via form=)', () => {
    const { container } = wrap(<Ga10Form schema={schema} onSubmit={vi.fn()} domId="bene-form" />);
    const form = container.querySelector('form#bene-form');
    expect(form).not.toBeNull();
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
  });

  it('surfaces externalErrors on the matching field', async () => {
    wrap(
      <Ga10Form
        schema={[{ name: 'email', type: 'email', label: 'Email' }]}
        onSubmit={vi.fn()}
        externalErrors={{ email: 'Already taken' }}
      />,
    );
    await waitFor(() => expect(screen.getByText('Already taken')).toBeInTheDocument());
  });
});

describe('<Ga10Form> — formId|schema XOR guard', () => {
  it('throws when neither schema nor formId is provided', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => wrap(<Ga10Form onSubmit={vi.fn()} />)).toThrow(/exactly one/i);
    spy.mockRestore();
  });

  it('throws when both schema and formId are provided', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => wrap(<Ga10Form schema={schema} formId="abc" onSubmit={vi.fn()} />)).toThrow(
      /exactly one/i,
    );
    spy.mockRestore();
  });
});
