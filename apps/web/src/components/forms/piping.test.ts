import { describe, it, expect } from 'vitest';
import { resolvePiping, hasPiping } from './piping';

describe('REQ-8 piping', () => {
  it('replaces a single token', () => {
    expect(resolvePiping('Hi {{field.name}}', { name: 'Abel' })).toBe('Hi Abel');
  });

  it('renders empty for missing values, not "undefined"', () => {
    expect(resolvePiping('Hi {{field.name}}', {})).toBe('Hi ');
    expect(resolvePiping('Hi {{field.name}}', { name: null })).toBe('Hi ');
  });

  it('joins array values with comma', () => {
    expect(resolvePiping('Picked {{field.tags}}', { tags: ['a', 'b', 'c'] })).toBe('Picked a, b, c');
  });

  it('uses label/code for object values', () => {
    expect(resolvePiping('{{field.role}}', { role: { code: 'X', label: 'Admin' } })).toBe('Admin');
    expect(resolvePiping('{{field.role}}', { role: { code: 'X' } })).toBe('X');
  });

  it('tolerates whitespace inside braces', () => {
    expect(resolvePiping('{{ field.x }}', { x: 1 })).toBe('1');
  });

  it('hasPiping detects the marker', () => {
    expect(hasPiping('hello {{field.a}}')).toBe(true);
    expect(hasPiping('hello world')).toBe(false);
    expect(hasPiping(null)).toBe(false);
  });
});
