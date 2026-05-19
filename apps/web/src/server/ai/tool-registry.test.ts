import { describe, expect, it } from 'vitest';
import { ToolRegistry } from './tool-registry';

describe('ToolRegistry — navigation search', () => {
  it('returns all tools when query is empty', () => {
    const registry = new ToolRegistry();
    const results = registry.search('');
    expect(results.length).toBeGreaterThan(0);
  });

  it('scores by keyword match', () => {
    const registry = new ToolRegistry();
    const results = registry.search('home');
    expect(results[0]?.tool.id).toBe('nav.home');
  });

  it('returns navigation tool href via execute', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('nav.home');
    expect(result.result).toBe('/');
    expect(result.needsConfirmation).toBeUndefined();
  });
});

describe('ToolRegistry — HITL (irreversible tool guard)', () => {
  it('returns needsConfirmation for irreversible tool without confirmed flag', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('delete_record');
    expect(result.needsConfirmation).toBe(true);
    expect(result.result).toBeUndefined();
  });

  it('returns needsConfirmation for create_beneficiary without confirmed flag', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('create_beneficiary', { args: { name: 'Ana', nationalId: '12345' } });
    expect(result.needsConfirmation).toBe(true);
    expect(result.result).toBeUndefined();
  });

  it('executes irreversible tool when confirmed=true', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('delete_record', {
      confirmed: true,
      args: { entityType: 'beneficiary', entityId: 'abc-123' },
    });
    expect(result.needsConfirmation).toBeUndefined();
    expect(result.result).toBeDefined();
    expect(typeof result.result).toBe('string');
  });

  it('executes non-irreversible tool without confirmation', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('search_beneficiaries', { args: { query: 'Ana' } });
    expect(result.needsConfirmation).toBeUndefined();
    expect(result.result).toBeDefined();
  });

  it('returns empty result for unknown tool', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('nonexistent_tool');
    expect(result.result).toBeUndefined();
    expect(result.needsConfirmation).toBeUndefined();
  });
});
