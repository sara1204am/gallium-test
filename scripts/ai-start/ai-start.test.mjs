// Unit + integration tests for the ai-start modules. Node built-in test runner.
// Run: node --test scripts/ai-start/ai-start.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { hashRaw, diffComponents, componentKey } from './model.mjs';
import { validateComponent } from './validate.mjs';
import { loadState, saveState } from './state.mjs';
import { loadConfig, DEFAULT_CONFIG } from './config.mjs';
import { discover } from './discover.mjs';
import { renderReport } from './report.mjs';
import { restartMenu } from './menu.mjs';
import { makeT, normalizeLang, translateReason } from './i18n.mjs';

const skill = (over = {}) => ({
  id: 's',
  type: 'skill',
  source: 'x',
  description: 'd',
  raw: '---\ndescription: d\n---\n# Title\n',
  ...over,
});
const agentRaw = (over = {}) =>
  JSON.stringify({
    id: 'agent.x',
    model: 'm',
    triggers: ['a'],
    responsibilities: ['r'],
    depends_on: [],
    ...over,
  });

// ---------- model ----------
test('hashRaw is stable and content-sensitive', () => {
  assert.equal(hashRaw('abc'), hashRaw('abc'));
  assert.notEqual(hashRaw('abc'), hashRaw('abd'));
});

test('diffComponents classifies new / active / changed', () => {
  const comps = [skill({ id: 'a', raw: 'A' }), skill({ id: 'b', raw: 'B' })];
  const prev = {
    components: {
      'skill:a': { status: 'ok', hash: hashRaw('A') },
      'skill:b': { status: 'ok', hash: hashRaw('OLD') },
    },
  };
  const diffs = diffComponents(comps, prev);
  const byId = Object.fromEntries(diffs.map((d) => [d.component.id, d]));
  assert.equal(byId.a.isActive, true);
  assert.equal(byId.b.isChanged, true);
  assert.equal(byId.b.isActive, false);
  const fresh = diffComponents([skill({ id: 'c' })], { components: {} });
  assert.equal(fresh[0].isNew, true);
});

// ---------- validate ----------
test('skill validation: ok and each failure mode', () => {
  assert.equal(validateComponent(skill()).status, 'ok');
  assert.equal(validateComponent(skill({ raw: '' })).reasonCode, 'skill.unreadable');
  assert.equal(validateComponent(skill({ description: '' })).reasonCode, 'skill.no-description');
  assert.equal(
    validateComponent(skill({ raw: '---\ndescription: d\n---\nno title\n' })).reasonCode,
    'skill.no-title',
  );
});

test('agent validation: ok and missing model', () => {
  const ok = { id: 'agent.x', type: 'agent', source: 'm', description: 'r', raw: agentRaw() };
  assert.equal(validateComponent(ok).status, 'ok');
  const noModel = { ...ok, raw: agentRaw({ model: undefined }) };
  const res = validateComponent(noModel);
  assert.equal(res.reasonCode, 'agent.no-model');
  assert.equal(res.reasonParams.id, 'agent.x');
});

test('sub-agent validation: resolved vs unresolved dependency', () => {
  const all = [
    {
      id: 'agent.base',
      type: 'agent',
      source: 'm',
      description: '',
      raw: agentRaw({ id: 'agent.base' }),
    },
    {
      id: 'agent.sub',
      type: 'sub-agent',
      source: 'm',
      description: '',
      raw: agentRaw({ id: 'agent.sub', depends_on: ['agent.base'] }),
    },
  ];
  assert.equal(validateComponent(all[1], all).status, 'ok');
  const unresolved = {
    ...all[1],
    raw: agentRaw({ id: 'agent.sub', depends_on: ['agent.missing'] }),
  };
  const res = validateComponent(unresolved, all);
  assert.equal(res.reasonCode, 'subAgent.unresolvedDep');
  assert.equal(res.reasonParams.dep, 'agent.missing');
});

test('unknown component type passes by default', () => {
  assert.equal(
    validateComponent({ id: 'p', type: 'plugin', source: '', description: '', raw: '' }).status,
    'ok',
  );
});

// ---------- state ----------
test('state save/load round-trip and empty default', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aistate-'));
  assert.deepEqual(await loadState(dir, 'missing.json'), {
    lastRun: null,
    os: null,
    components: {},
  });
  const state = {
    lastRun: 'now',
    os: 'Linux',
    components: { 'skill:a': { status: 'ok', hash: 'h' } },
  };
  await saveState(dir, 's.json', state);
  assert.deepEqual(await loadState(dir, 's.json'), state);
});

// ---------- config ----------
test('loadConfig returns defaults when no ai.config.json present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aiconf-'));
  const cfg = await loadConfig(dir);
  assert.equal(cfg.componentTypes.length, DEFAULT_CONFIG.componentTypes.length);
  assert.equal(cfg.componentTypes[0].type, 'skill');
});

// ---------- discover (integration over a temp fixture) ----------
test('discover finds skills (glob) and agents (manifest)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aidisc-'));
  await mkdir(join(root, '.claude/skills/demo'), { recursive: true });
  await writeFile(
    join(root, '.claude/skills/demo/SKILL.md'),
    '---\ndescription: Demo skill\n---\n# Demo\n',
  );
  await mkdir(join(root, 'm'), { recursive: true });
  await writeFile(
    join(root, 'm/manifest.json'),
    JSON.stringify({
      agents: [
        {
          id: 'agent.root',
          model: 'x',
          triggers: ['t'],
          responsibilities: ['Lead'],
          depends_on: [],
        },
        {
          id: 'agent.child',
          model: 'x',
          triggers: ['t'],
          responsibilities: ['Help'],
          depends_on: ['agent.root'],
        },
      ],
    }),
  );
  const config = {
    componentTypes: [
      {
        type: 'skill',
        source: { kind: 'glob', pattern: '.claude/skills/*/SKILL.md' },
        descriptionFrom: 'frontmatter.description',
      },
      {
        type: 'agent',
        source: { kind: 'manifest', path: 'm/manifest.json', select: 'depends_on.empty' },
        descriptionFrom: 'responsibilities[0]',
      },
      {
        type: 'sub-agent',
        source: { kind: 'manifest', path: 'm/manifest.json', select: 'depends_on.nonEmpty' },
        descriptionFrom: 'responsibilities[0]',
      },
    ],
  };
  const comps = await discover(root, config);
  assert.equal(comps.find((c) => c.type === 'skill').id, 'demo');
  assert.equal(comps.find((c) => c.type === 'skill').description, 'Demo skill');
  assert.equal(comps.find((c) => c.type === 'agent').id, 'agent.root');
  assert.equal(comps.find((c) => c.type === 'sub-agent').id, 'agent.child');
});

// ---------- report ----------
test('renderReport escapes pipes, counts, and lists issues', () => {
  const t = makeT('en');
  const md = renderReport({
    t,
    dateTime: '2026-01-01',
    osLabel: 'Linux',
    components: [
      { id: 'a', type: 'skill', statusSymbol: '✓', statusLabel: 'started', description: 'x|y' },
      { id: 'b', type: 'skill', statusSymbol: '✗', statusLabel: 'error', description: 'bad' },
    ],
    issues: [{ id: 'b', type: 'skill', reason: 'broken' }],
  });
  assert.match(md, /# AI Environment/);
  assert.match(md, /x\\\|y/); // pipe escaped
  assert.match(md, /2 total · 1 ✓ · 1 ✗ · 0 skipped/);
  assert.match(md, /- ✗ b \(skill\): broken/);
});

// ---------- menu ----------
function fakeRl(answer) {
  return { question: async () => answer };
}
test('restartMenu parses all / numbers / empty / junk', async () => {
  const t = makeT('en');
  const active = [
    { id: 'a', type: 'skill', description: '' },
    { id: 'b', type: 'skill', description: '' },
    { id: 'c', type: 'skill', description: '' },
  ];
  assert.equal((await restartMenu(fakeRl('all'), active, t)).length, 3);
  assert.deepEqual(
    (await restartMenu(fakeRl('1,3'), active, t)).map((x) => x.id),
    ['a', 'c'],
  );
  assert.deepEqual(await restartMenu(fakeRl(''), active, t), []);
  assert.deepEqual(await restartMenu(fakeRl('9,foo'), active, t), []);
  assert.deepEqual(await restartMenu(fakeRl('all'), [], t), []);
});

// ---------- i18n ----------
test('i18n interpolation, language normalization, reason translation', () => {
  assert.equal(
    makeT('en')('summary.counts', { total: 1, ok: 1, error: 0, skipped: 0 }),
    '1 total · 1 ✓ · 0 ✗ · 0 skipped',
  );
  assert.equal(normalizeLang('Español'), 'es');
  assert.equal(normalizeLang('whatever'), 'en');
  const reason = translateReason(makeT('en'), {
    status: 'error',
    reasonCode: 'agent.no-model',
    reasonParams: { id: 'agent.x' },
  });
  assert.match(reason, /agent.x/);
  assert.equal(translateReason(makeT('en'), { status: 'ok' }), '');
});
