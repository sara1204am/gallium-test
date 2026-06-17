import { describe, expect, it } from 'vitest';
import { ToolRegistry } from './tool-registry';
import { AGENT_TOOLS, type AgentTool } from './tools/agent-tools';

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
  // A test-only irreversible tool to exercise the guard branch. The shipped
  // AGENT_TOOLS are all non-irreversible by design (see invariant test below),
  // so the guard is verified here via an injected tool set.
  const irreversibleTool: AgentTool = {
    id: 'delete_record',
    name: 'delete_record',
    description: 'Permanently delete a record (test-only irreversible tool).',
    parameters: {
      entityType: { type: 'string', description: 'Entity type', required: true },
      entityId: { type: 'string', description: 'Entity id', required: true },
    },
    irreversible: true,
  };

  it('returns needsConfirmation for an irreversible tool without confirmed flag', () => {
    const registry = new ToolRegistry({ agentTools: [irreversibleTool] });
    const result = registry.execute('delete_record', {
      args: { entityType: 'beneficiary', entityId: 'abc-123' },
    });
    expect(result.needsConfirmation).toBe(true);
    expect(result.result).toBeUndefined();
  });

  it('executes an irreversible tool when confirmed=true', () => {
    const registry = new ToolRegistry({ agentTools: [irreversibleTool] });
    const result = registry.execute('delete_record', {
      confirmed: true,
      args: { entityType: 'beneficiary', entityId: 'abc-123' },
    });
    expect(result.needsConfirmation).toBeUndefined();
    expect(result.result).toBeDefined();
    expect(typeof result.result).toBe('string');
  });

  it('executes a non-irreversible tool without confirmation', () => {
    // search_records is a real, shipped, non-irreversible agent tool.
    const registry = new ToolRegistry();
    const result = registry.execute('search_records', { args: { query: 'Ana' } });
    expect(result.needsConfirmation).toBeUndefined();
    expect(result.result).toBeDefined();
  });

  it('never gates a prefill tool behind confirmation (assistant never writes directly)', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('prefill_beneficiary', {
      args: { firstName: 'Ana', lastName: 'Pérez' },
    });
    expect(result.needsConfirmation).toBeUndefined();
    expect(result.result).toBeDefined();
  });

  it('ships no irreversible agent tools (locked design invariant)', () => {
    expect(AGENT_TOOLS.every((t) => t.irreversible !== true)).toBe(true);
  });

  it('returns empty result for unknown tool', () => {
    const registry = new ToolRegistry();
    const result = registry.execute('nonexistent_tool');
    expect(result.result).toBeUndefined();
    expect(result.needsConfirmation).toBeUndefined();
  });
});
