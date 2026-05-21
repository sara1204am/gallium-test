// node:test — `node --test scripts/docs/generate.test.mjs`
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseAdrLog } from './parse-adr.mjs';
import { parsePrismaModels } from './parse-prisma.mjs';
import {
  firstProseLine,
  firstHeading,
  parseRulePaths,
  parseSkillDescription,
} from './scan.mjs';
import {
  spliceBlock,
  startMarker,
  endMarker,
  renderAdrTable,
  renderAgentsMdInventory,
  renderRulesInventory,
  renderSkillsInventory,
} from './render.mjs';

// ─── parse-adr ────────────────────────────────────────────────────────────

test('parseAdrLog extracts a complete ADR', () => {
  const text = [
    '# ADR Log',
    '',
    '## ADR-013: Centralized monitoring',
    '',
    '**Date:** 2026-05-20',
    '**Status:** accepted',
    '**Context:** something',
    '',
  ].join('\n');
  const { adrs, errors } = parseAdrLog(text);
  assert.equal(adrs.length, 1);
  assert.equal(adrs[0].number, '013');
  assert.equal(adrs[0].title, 'Centralized monitoring');
  assert.equal(adrs[0].date, '2026-05-20');
  assert.equal(adrs[0].status, 'accepted');
  assert.deepEqual(errors, []);
});

test('parseAdrLog reports missing metadata', () => {
  const text = '## ADR-001: Missing fields\n\nNo metadata here.\n';
  const { adrs, errors } = parseAdrLog(text);
  assert.equal(adrs.length, 1);
  assert.equal(errors.length, 2);
  assert.ok(errors[0].includes('Date'));
  assert.ok(errors[1].includes('Status'));
});

test('parseAdrLog handles multiple ADRs', () => {
  const text = [
    '## ADR-001: First',
    '**Date:** 2026-01-01',
    '**Status:** accepted',
    '',
    '## ADR-002: Second',
    '**Date:** 2026-02-01',
    '**Status:** superseded by ADR-003',
    '',
  ].join('\n');
  const { adrs } = parseAdrLog(text);
  assert.equal(adrs.length, 2);
  assert.equal(adrs[1].status, 'superseded by ADR-003');
});

// ─── parse-prisma ─────────────────────────────────────────────────────────

test('parsePrismaModels extracts model names', () => {
  const text = [
    'generator client { provider = "prisma-client-js" }',
    '',
    'model user {',
    '  id Int @id',
    '}',
    '',
    'model office {',
    '  id Int @id',
    '}',
    '',
    '// model commented {',
    '',
    'model passkey_credential {',
    '  id Int @id',
    '}',
  ].join('\n');
  const models = parsePrismaModels(text);
  assert.deepEqual(models, ['office', 'passkey_credential', 'user']);
});

test('parsePrismaModels returns empty for no models', () => {
  assert.deepEqual(parsePrismaModels(''), []);
  assert.deepEqual(parsePrismaModels('// nothing'), []);
});

// ─── scan helpers ─────────────────────────────────────────────────────────

test('firstProseLine skips frontmatter and headings', () => {
  const text = [
    '---',
    'paths:',
    '  - "foo"',
    '---',
    '',
    '# Title',
    '',
    'This is the first prose line.',
    '',
    'Second paragraph.',
  ].join('\n');
  assert.equal(firstProseLine(text), 'This is the first prose line.');
});

test('firstProseLine returns empty when no prose', () => {
  assert.equal(firstProseLine('# Only heading\n'), '');
});

test('firstHeading returns first H1', () => {
  const text = '---\npaths:\n  - "x"\n---\n\n# My Rule\n\nBody\n';
  assert.equal(firstHeading(text), 'My Rule');
});

test('parseRulePaths extracts glob array', () => {
  const text = [
    '---',
    'paths:',
    '  - "apps/web/src/server/auth/**/*.ts"',
    '  - "apps/web/middleware.ts"',
    '---',
    '',
    '# Rule',
  ].join('\n');
  assert.deepEqual(parseRulePaths(text), [
    'apps/web/src/server/auth/**/*.ts',
    'apps/web/middleware.ts',
  ]);
});

test('parseRulePaths returns empty when no frontmatter', () => {
  assert.deepEqual(parseRulePaths('# No frontmatter\n'), []);
});

test('parseSkillDescription extracts description frontmatter', () => {
  const text = [
    '---',
    'description: Add a new field type to the form engine.',
    '---',
    '',
    '# Skill',
  ].join('\n');
  assert.equal(
    parseSkillDescription(text),
    'Add a new field type to the form engine.',
  );
});

// ─── render: splice ───────────────────────────────────────────────────────

test('spliceBlock inserts new block when marker absent', () => {
  const before = '# Doc\n\nSome prose.\n';
  const after = spliceBlock(before, 'test-block', 'BODY');
  assert.ok(after.includes(startMarker('test-block')));
  assert.ok(after.includes(endMarker('test-block')));
  assert.ok(after.includes('BODY'));
  assert.ok(after.startsWith('# Doc'));
});

test('spliceBlock replaces existing block content', () => {
  const before = [
    '# Doc',
    '',
    startMarker('x'),
    'OLD CONTENT',
    endMarker('x'),
    '',
    'Trailing prose.',
  ].join('\n');
  const after = spliceBlock(before, 'x', 'NEW CONTENT');
  assert.ok(after.includes('NEW CONTENT'));
  assert.ok(!after.includes('OLD CONTENT'));
  assert.ok(after.includes('Trailing prose.'));
});

test('spliceBlock is idempotent — second run is byte-identical', () => {
  const before = '# Doc\n';
  const first = spliceBlock(before, 'x', 'BODY');
  const second = spliceBlock(first, 'x', 'BODY');
  assert.equal(first, second);
});

test('spliceBlock distinguishes multiple block ids in same file', () => {
  let doc = '# Doc\n';
  doc = spliceBlock(doc, 'alpha', 'A-CONTENT');
  doc = spliceBlock(doc, 'beta', 'B-CONTENT');
  assert.ok(doc.includes('A-CONTENT'));
  assert.ok(doc.includes('B-CONTENT'));
  doc = spliceBlock(doc, 'alpha', 'A-UPDATED');
  assert.ok(doc.includes('A-UPDATED'));
  assert.ok(doc.includes('B-CONTENT'));
  assert.ok(!doc.includes('A-CONTENT'));
});

// ─── render: tables ───────────────────────────────────────────────────────

test('renderAdrTable produces a table row per ADR', () => {
  const scan = {
    adrs: [
      { number: '001', title: 'First', status: 'accepted', date: '2026-01-01' },
      { number: '002', title: 'Second', status: 'superseded', date: '2026-02-01' },
    ],
  };
  const md = renderAdrTable(scan);
  assert.ok(md.includes('| ADR-001 | First | accepted | 2026-01-01 |'));
  assert.ok(md.includes('| ADR-002 | Second | superseded | 2026-02-01 |'));
});

test('renderAdrTable handles empty list', () => {
  const md = renderAdrTable({ adrs: [] });
  assert.ok(md.includes('no ADRs found'));
});

test('renderRulesInventory renders rule rows', () => {
  const scan = {
    rules: [
      { name: 'auth-acl', heading: 'Auth & ACL', paths: ['a', 'b', 'c'] },
    ],
  };
  const md = renderRulesInventory(scan);
  assert.ok(md.includes('`auth-acl`'));
  assert.ok(md.includes('Auth & ACL'));
  assert.ok(md.includes('| 3 |'));
});

test('renderSkillsInventory renders skill rows', () => {
  const scan = {
    skills: [
      { name: 'add-api-endpoint', description: 'Add a REST endpoint.' },
    ],
  };
  const md = renderSkillsInventory(scan);
  assert.ok(md.includes('`add-api-endpoint`'));
  assert.ok(md.includes('Add a REST endpoint.'));
});

test('renderAgentsMdInventory escapes pipes', () => {
  const scan = {
    agentsMdFiles: [{ path: 'a/AGENTS.md', firstLine: 'Has | pipe' }],
  };
  const md = renderAgentsMdInventory(scan);
  assert.ok(md.includes('Has \\| pipe'));
});
