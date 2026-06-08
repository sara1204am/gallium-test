// @vitest-environment jsdom
// biome-ignore-all lint/suspicious/noTemplateCurlyInString: literal ${ref} tokens are the XLSForm expression syntax under test
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import {
  ExpressionInput,
  extractRefs,
  unknownRefs,
} from '../ui/ExpressionInput';
import { renderWithProviders } from './test-utils';

describe('extractRefs', () => {
  it('pulls every ${ref} key, deduplicated and in order', () => {
    expect(extractRefs('${age} >= 18 and ${age} < ${max}')).toEqual([
      'age',
      'max',
    ]);
  });

  it('trims whitespace inside the braces', () => {
    expect(extractRefs('${ name } = ${ other }')).toEqual(['name', 'other']);
  });

  it('returns nothing for a ref-free expression', () => {
    expect(extractRefs('1 + 2')).toEqual([]);
  });
});

describe('unknownRefs', () => {
  it('flags refs absent from the known set', () => {
    expect(unknownRefs('${age} > ${weight}', ['age'])).toEqual(['weight']);
  });

  it('returns nothing when all refs are known', () => {
    expect(unknownRefs('${age} > 18', new Set(['age']))).toEqual([]);
  });
});

describe('ExpressionInput', () => {
  it('flags an unknown reference and reports invalid', () => {
    const onValidityChange = vi.fn();
    renderWithProviders(
      <ExpressionInput
        value="${missing} >= 1"
        onChange={() => {}}
        knownKeys={['age']}
        onValidityChange={onValidityChange}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('missing');
    expect(onValidityChange).toHaveBeenLastCalledWith(false);
  });

  it('renders the AI slot when provided', () => {
    renderWithProviders(
      <ExpressionInput
        value="${age} >= 18"
        onChange={() => {}}
        knownKeys={['age']}
        aiSlot={<button type="button">Suggest with AI</button>}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Suggest with AI' }),
    ).toBeInTheDocument();
    // Valid expression → no error alert.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
