// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { suggestionCache } from './suggestion-cache';

beforeEach(async () => {
  await suggestionCache.clear();
});

afterEach(async () => {
  await suggestionCache.clear();
});

describe('LocalSuggestionEngine.recordSelection + getSuggestions', () => {
  it('returns an empty list when nothing has been recorded', async () => {
    expect(await suggestionCache.getSuggestions('city', {})).toEqual([]);
  });

  it('records a selection and surfaces it with a confidence score', async () => {
    await suggestionCache.recordSelection('city', 'Madrid', {});
    const out = await suggestionCache.getSuggestions('city', {});
    expect(out).toEqual([{ value: 'Madrid', confidence: 0.1 }]);
  });

  it('increments the count on repeated selections (confidence saturates at 1)', async () => {
    for (let i = 0; i < 12; i += 1) await suggestionCache.recordSelection('city', 'Madrid', {});
    const out = await suggestionCache.getSuggestions('city', {});
    expect(out[0]?.confidence).toBe(1);
  });

  it('orders suggestions by descending count and caps at 5', async () => {
    await suggestionCache.recordSelection('city', 'A', {});
    await suggestionCache.recordSelection('city', 'B', {});
    await suggestionCache.recordSelection('city', 'B', {});
    for (const v of ['C', 'D', 'E', 'F']) await suggestionCache.recordSelection('city', v, {});
    const out = await suggestionCache.getSuggestions('city', {});
    expect(out).toHaveLength(5);
    expect(out[0]?.value).toBe('B');
  });

  it('scopes suggestions by the context key (set of filled field names)', async () => {
    await suggestionCache.recordSelection('city', 'Madrid', { country: 'ES' });
    // Same field, different context -> no match.
    expect(await suggestionCache.getSuggestions('city', {})).toEqual([]);
    // Same context (country filled) -> match.
    const out = await suggestionCache.getSuggestions('city', { country: 'ES' });
    expect(out[0]?.value).toBe('Madrid');
  });

  it('ignores empty/null context values when building the context key', async () => {
    await suggestionCache.recordSelection('city', 'Madrid', { country: '', region: null });
    // All context values were empty -> equivalent to no context.
    const out = await suggestionCache.getSuggestions('city', {});
    expect(out[0]?.value).toBe('Madrid');
  });

  it('clear() empties the cache', async () => {
    await suggestionCache.recordSelection('city', 'Madrid', {});
    await suggestionCache.clear();
    expect(await suggestionCache.getSuggestions('city', {})).toEqual([]);
  });
});
