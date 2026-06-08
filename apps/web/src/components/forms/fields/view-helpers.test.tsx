// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import type { FormField } from '@ga10/shared';
import {
  ViewText,
  ViewBoolean,
  ViewOption,
  ViewOptionList,
  lookupOptionLabel,
} from './view-helpers';

describe('REQ-14 view-helpers', () => {
  it('ViewText renders an em-dash for empty values', () => {
    const { container } = render(<ViewText value={null} />);
    expect(container.textContent).toBe('—');
  });

  it('ViewText renders the string value', () => {
    const { container } = render(<ViewText value="hello" />);
    expect(container.textContent).toBe('hello');
  });

  it('ViewBoolean shows a check when truthy', () => {
    const { container } = render(<ViewBoolean value={true} />);
    expect(container.textContent).toBe('✓');
  });

  it('ViewBoolean shows a dash when falsy', () => {
    const { container } = render(<ViewBoolean value={false} />);
    expect(container.textContent).toBe('—');
  });

  it('lookupOptionLabel resolves inline option labels', () => {
    const field = {
      name: 'color',
      type: 'select',
      options: [
        { value: 'r', label: 'Red' },
        { value: 'b', label: 'Blue' },
      ],
    } as FormField;
    expect(lookupOptionLabel(field, 'b')).toBe('Blue');
  });

  it('lookupOptionLabel resolves catalog labels by code/uid', () => {
    const field = { name: 'city', type: 'select', catalog: { catalog: 'cities' } } as FormField;
    const catalogs = { cities: [{ code: 'NYC', uid: 'u1', label: 'New York' }] };
    expect(lookupOptionLabel(field, 'NYC', catalogs)).toBe('New York');
    expect(lookupOptionLabel(field, 'u1', catalogs)).toBe('New York');
  });

  it('ViewOption falls back to the raw value when no match', () => {
    const field = { name: 'x', type: 'select', options: [] } as unknown as FormField;
    const { container } = render(<ViewOption field={field} value="zzz" />);
    expect(container.textContent).toBe('zzz');
  });

  it('ViewOptionList renders a dash for an empty array', () => {
    const field = { name: 'x', type: 'multiselect', options: [] } as unknown as FormField;
    const { container } = render(<ViewOptionList field={field} value={[]} />);
    expect(container.textContent).toBe('—');
  });

  it('ViewOptionList renders each selected label', () => {
    const field = {
      name: 'tags',
      type: 'multiselect',
      options: [
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
      ],
    } as FormField;
    const { container } = render(<ViewOptionList field={field} value={['a', 'b']} />);
    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).toContain('Beta');
  });
});
