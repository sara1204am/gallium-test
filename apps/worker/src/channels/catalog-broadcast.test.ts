import { describe, it, expect } from 'vitest';
import { resolveWsChannel } from './catalog-broadcast.helpers';

describe('resolveWsChannel', () => {
  it('maps the global suffix to the broadcast channel (reaches everyone)', () => {
    expect(resolveWsChannel('catalog:changed:global')).toBe('broadcast');
  });

  it('maps an office suffix to that office channel only (no cross-office leak)', () => {
    expect(resolveWsChannel('catalog:changed:off_123')).toBe('office:off_123');
  });

  it('treats any non-global suffix as an office id', () => {
    expect(resolveWsChannel('catalog:changed:abc-def')).toBe('office:abc-def');
  });
});
