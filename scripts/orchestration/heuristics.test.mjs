// node:test — `node --test scripts/orchestration/heuristics.test.mjs`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, adjustForSloc, applyOverride } from './heuristics.mjs';
import { parseFrontmatter } from './frontmatter.mjs';
import { validate, buildPayload, spliceAutoBlock, renderAutoBlock, AUTO_START, AUTO_END } from './render.mjs';

// ─── heuristics.classify ─────────────────────────────────────────────────

const cases = [
  ['apps/web/src/server/auth/jwt.ts',                          'agent.security-auth',     'opus'],
  ['apps/web/middleware.ts',                                   'agent.security-auth',     'opus'],
  ['apps/web/prisma/schema.prisma',                            'agent.prisma',            'opus'],
  ['apps/web/src/server/repositories/foo.repository.ts',       'agent.prisma',            'opus'],
  ['packages/shared/src/schemas/foo.ts',                       'agent.contracts',         'opus'],
  ['packages/shared/src/types/jobs.ts',                        'agent.contracts',         'opus'],
  ['packages/shared/src/types/forms.ts',                       'agent.forms-engine',      'opus'],
  ['apps/web/src/server/ai/client.ts',                         'agent.ai-core',           'opus'],
  ['apps/web/src/server/services/ai-agent.service.ts',         'agent.ai-core',           'opus'],
  ['apps/web/src/server/services/forge/extract.ts',            'agent.ai-core',           'opus'],
  ['apps/web/src/lib/db/offline-db.ts',                        'agent.offline-sync',      'opus'],
  ['apps/web/src/lib/sync/sync-engine.ts',                     'agent.offline-sync',      'opus'],
  ['apps/web/src/server/services/sync.service.ts',             'agent.offline-sync',      'opus'],
  ['apps/web/src/server/services/form-engine/publish.service.ts','agent.forms-engine',    'opus'],
  ['apps/web/src/components/forms/Ga10FormsRenderer.tsx',      'agent.forms-engine',      'opus'],
  ['packages/shared/src/types/forms-zod.ts',                   'agent.forms-engine',      'opus'],
  ['apps/web/src/app/api/beneficiaries/route.ts',              'agent.api-routes',        'sonnet'],
  ['apps/web/src/app/(dashboard)/beneficiaries/page.tsx',      'agent.pages',             'sonnet'],
  ['apps/worker/src/jobs/ocr.job.ts',                          'agent.worker-jobs',       'sonnet'],
  ['apps/worker/src/ws/server.ts',                             'agent.worker-realtime',   'sonnet'],
  ['apps/web/src/components/DataBrowser/index.tsx',            'agent.components-feature','sonnet'],
  ['apps/web/src/lib/api/client.ts',                           'agent.client-lib',        'sonnet'],
  ['apps/web/messages/es.json',                                'agent.i18n',              'haiku'],
  ['apps/web/src/i18n/request.ts',                             'agent.i18n',              'haiku'],
  ['docker-compose.yml',                                       'agent.infra-ops',         'haiku'],
  ['nginx/site.conf',                                          'agent.infra-ops',         'haiku'],
  ['.github/workflows/ci.yml',                                 'agent.infra-ops',         'haiku'],
  ['packages/mcp/src/server.ts',                               'agent.mcp',               'sonnet'],
  ['apps/web/src/server/services/billing.service.ts',          'agent.services-domain',   'sonnet'],
  ['something/weird/unknown.ts',                               'agent.services-domain',   'sonnet'], // default
];

for (const [path, expectedAgent, expectedTier] of cases) {
  test(`classify(${path}) → ${expectedAgent}/${expectedTier}`, () => {
    const v = classify(path);
    assert.equal(v.agent_id, expectedAgent);
    assert.equal(v.tier, expectedTier);
  });
}

test('forms-engine rule wins over generic services rule', () => {
  assert.equal(
    classify('apps/web/src/server/services/form-engine/authoring.service.ts').agent_id,
    'agent.forms-engine',
  );
});

test('ai-core rule wins over generic services rule', () => {
  assert.equal(
    classify('apps/web/src/server/services/ai-databrowser.service.ts').agent_id,
    'agent.ai-core',
  );
});

test('offline-sync rule wins over generic services rule', () => {
  assert.equal(
    classify('apps/web/src/server/services/sync.service.ts').agent_id,
    'agent.offline-sync',
  );
});

// ─── adjustForSloc ───────────────────────────────────────────────────────

test('sloc > 8000 promotes sonnet → opus', () => {
  const before = classify('apps/web/src/server/services/foo.service.ts');
  const after = adjustForSloc(before, 9000);
  assert.equal(after.tier, 'opus');
  assert.equal(after._adjusted, 'sloc>8000');
});

test('sloc < 200 with no cross-module exports demotes sonnet → haiku', () => {
  const before = classify('apps/web/src/server/services/tiny.service.ts');
  const after = adjustForSloc(before, 50, { exportsCrossModule: false });
  assert.equal(after.tier, 'haiku');
});

test('opus modules are never adjusted', () => {
  const before = classify('apps/web/src/server/auth/jwt.ts');
  const after = adjustForSloc(before, 9000);
  assert.equal(after.tier, 'opus');
});

// ─── applyOverride ───────────────────────────────────────────────────────

test('override.tier wins over heuristic', () => {
  const before = classify('apps/web/src/server/services/billing.service.ts');
  const after = applyOverride(before, { tier: 'opus', complexity: 'very-high' });
  assert.equal(after.tier, 'opus');
  assert.equal(after.complexity, 'very-high');
});

test('override.skip=true is propagated', () => {
  const v = applyOverride(classify('apps/web/src/server/services/foo.service.ts'), { skip: true });
  assert.equal(v.skip, true);
});

test('override.depends_on + owns are copied through', () => {
  const v = applyOverride({}, { depends_on: ['a', 'b'], owns: ['service'] });
  assert.deepEqual(v.depends_on, ['a', 'b']);
  assert.deepEqual(v.owns, ['service']);
});

// ─── frontmatter parser ─────────────────────────────────────────────────

test('parseFrontmatter handles the canonical override shape', () => {
  const text = [
    '---',
    'orchestration:',
    '  id: beneficiary',
    '  tier: opus',
    '  depends_on: [shared-contracts, prisma-data]',
    '  skip: false',
    '---',
    '',
    '# AGENTS.md — Beneficiary',
  ].join('\n');
  const fm = parseFrontmatter(text);
  assert.equal(fm.orchestration.id, 'beneficiary');
  assert.equal(fm.orchestration.tier, 'opus');
  assert.deepEqual(fm.orchestration.depends_on, ['shared-contracts', 'prisma-data']);
  assert.equal(fm.orchestration.skip, false);
});

test('parseFrontmatter returns null when there is no frontmatter', () => {
  assert.equal(parseFrontmatter('# Just a heading\n\nNo frontmatter here.'), null);
});

// ─── render: AUTO block splicing ────────────────────────────────────────

test('spliceAutoBlock replaces content between markers', () => {
  const before = `intro\n${AUTO_START}\nold content\n${AUTO_END}\noutro\n`;
  const replacement = `${AUTO_START}\nnew content\n${AUTO_END}`;
  const out = spliceAutoBlock(before, replacement);
  assert.match(out, /new content/);
  assert.doesNotMatch(out, /old content/);
  assert.match(out, /^intro\n/);
  assert.match(out, /outro\n$/);
});

test('spliceAutoBlock wraps an existing json fence on first run', () => {
  const before = '# Title\n\n```json\n{"old": true}\n```\n\nrest';
  const replacement = `${AUTO_START}\n\n\`\`\`json\n{"new": true}\n\`\`\`\n\n${AUTO_END}`;
  const out = spliceAutoBlock(before, replacement);
  assert.match(out, /AUTO:START/);
  assert.match(out, /"new": true/);
  assert.doesNotMatch(out, /"old": true/);
});

// ─── render: validate ──────────────────────────────────────────────────

test('validate flags playbook steps that reference unknown agents', () => {
  const manifest = {
    agents: [{ id: 'agent.a', parallel_group: 'g', depends_on: [] }],
    parallel_groups: [{ id: 'g' }],
    playbooks: { foo: ['agent.a', 'agent.nope'] },
  };
  const scan = { modules: [] };
  const errs = validate(manifest, scan);
  assert.ok(errs.some((e) => e.includes('agent.nope')));
});

test('validate flags modules whose agent_id is not in the manifest', () => {
  const manifest = {
    agents: [{ id: 'agent.a', parallel_group: 'g', depends_on: [] }],
    parallel_groups: [{ id: 'g' }],
    playbooks: {},
  };
  const scan = { modules: [{ path: 'x', agent_id: 'agent.ghost' }] };
  const errs = validate(manifest, scan);
  assert.ok(errs.some((e) => e.includes('agent.ghost')));
});

test('buildPayload populates each agent.scope from scan.byAgent', () => {
  const manifest = {
    agents: [{ id: 'agent.a', parallel_group: 'g', depends_on: [] }],
    parallel_groups: [{ id: 'g' }],
    defaults: {},
    playbooks: {},
    guardrails: [],
  };
  const scan = {
    modules: [{ id: 'm1', agent_id: 'agent.a' }],
    byAgent: { 'agent.a': ['m1'] },
    snapshot: {},
    generated_at: '2026-05-20',
  };
  const out = buildPayload(manifest, scan);
  assert.deepEqual(out.agents[0].scope, ['m1']);
  assert.deepEqual(out.parallel_groups[0].members, ['agent.a']);
});
