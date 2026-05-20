// Pure classification rules: given a module's relative path (and optionally
// SLOC), return { tier, complexity, fan_out, agent_id }.
//
// Adding a new module to the repo? The first matching rule wins. Add a new
// rule above the default if none of the existing ones describe the module's
// risk profile.

export const TIERS = Object.freeze({
  haiku: 'claude-haiku-4-5-20251001',
  sonnet: 'claude-sonnet-4-6',
  opus: 'claude-opus-4-7',
});

// `under(prefix)(p)` ⇒ true if `p` is exactly `prefix` (the directory itself)
// or any descendant of it. We use this everywhere instead of `startsWith` so
// the rules work for both file paths and directory roots.
const under = (prefix) => (p) => p === prefix || p.startsWith(prefix + '/');

// Each rule:
//   match:  (path: string) => boolean
//   verdict: { tier, complexity, fan_out, agent_id }
// Order matters — most specific first.
export const RULES = [
  {
    name: 'security-auth',
    match: (p) =>
      under('apps/web/src/server/auth')(p) ||
      under('apps/web/src/server/http')(p) ||
      p === 'apps/web/middleware.ts',
    verdict: { tier: 'opus', complexity: 'high', fan_out: 'very-high', agent_id: 'agent.security-auth' },
  },
  {
    name: 'prisma-data',
    match: (p) =>
      under('apps/web/prisma')(p) ||
      under('apps/web/src/server/repositories')(p),
    verdict: { tier: 'opus', complexity: 'high', fan_out: 'very-high', agent_id: 'agent.prisma' },
  },
  {
    name: 'forms-engine',
    match: (p) =>
      under('apps/web/src/server/services/form-engine')(p) ||
      under('apps/web/src/server/repositories/form-engine')(p) ||
      under('apps/web/src/components/form-engine')(p) ||
      under('apps/web/src/components/forms')(p) ||
      /^packages\/shared\/src\/(schemas|types)\/(form-engine|forms|forms-zod)\.ts$/.test(p),
    verdict: { tier: 'opus', complexity: 'very-high', fan_out: 'high', agent_id: 'agent.forms-engine' },
  },
  {
    name: 'shared-contracts',
    match: (p) =>
      under('packages/shared/src/schemas')(p) ||
      under('packages/shared/src/types')(p) ||
      under('packages/shared/src/dsl')(p) ||
      under('packages/shared/src/constants')(p),
    verdict: { tier: 'opus', complexity: 'medium', fan_out: 'very-high', agent_id: 'agent.contracts' },
  },
  {
    name: 'ai-core',
    match: (p) =>
      under('apps/web/src/server/ai')(p) ||
      /^apps\/web\/src\/server\/services\/ai-[^/]+\.service\.ts$/.test(p) ||
      under('apps/web/src/server/services/forge')(p),
    verdict: { tier: 'opus', complexity: 'high', fan_out: 'medium', agent_id: 'agent.ai-core' },
  },
  {
    name: 'offline-sync',
    match: (p) =>
      under('apps/web/src/lib/db')(p) ||
      under('apps/web/src/lib/sync')(p) ||
      p === 'apps/web/src/server/services/sync.service.ts' ||
      p === 'apps/web/src/server/repositories/sync.repository.ts',
    verdict: { tier: 'opus', complexity: 'very-high', fan_out: 'medium', agent_id: 'agent.offline-sync' },
  },
  {
    name: 'route-handlers',
    match: (p) =>
      /^apps\/web\/src\/app\/api\/.*\/route\.ts$/.test(p) ||
      // directory roots under /api are routing groups owned by this agent
      /^apps\/web\/src\/app\/api(\/[^/]+)?$/.test(p),
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'high', agent_id: 'agent.api-routes' },
  },
  {
    name: 'pages',
    match: (p) =>
      /^apps\/web\/src\/app\/.*\/page\.tsx$/.test(p) ||
      /^apps\/web\/src\/app\/\((dashboard|portal)\)(\/[^/]+)?$/.test(p),
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'medium', agent_id: 'agent.pages' },
  },
  {
    name: 'worker-jobs',
    match: (p) =>
      under('apps/worker/src/jobs')(p) ||
      under('apps/web/src/server/queues')(p),
    verdict: { tier: 'sonnet', complexity: 'medium-high', fan_out: 'medium', agent_id: 'agent.worker-jobs' },
  },
  {
    name: 'worker-realtime',
    match: (p) =>
      under('apps/worker/src/ws')(p) ||
      under('apps/worker/src/scheduler')(p) ||
      p === 'apps/worker/src/index.ts',
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'low', agent_id: 'agent.worker-realtime' },
  },
  {
    name: 'components-feature',
    match: under('apps/web/src/components'),
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'high', agent_id: 'agent.components-feature' },
  },
  {
    name: 'client-lib',
    match: under('apps/web/src/lib'),
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'high', agent_id: 'agent.client-lib' },
  },
  {
    name: 'i18n',
    match: (p) =>
      /^apps\/web\/messages(\/[a-z]{2}\.json)?$/.test(p) ||
      under('apps/web/src/i18n')(p),
    verdict: { tier: 'haiku', complexity: 'low', fan_out: 'low', agent_id: 'agent.i18n' },
  },
  {
    name: 'infra-ops',
    match: (p) =>
      /^docker-compose.*\.ya?ml$/.test(p) ||
      under('nginx')(p) ||
      under('infra')(p) ||
      under('.github/workflows')(p) ||
      p === '.env.example',
    verdict: { tier: 'haiku', complexity: 'low', fan_out: 'low', agent_id: 'agent.infra-ops' },
  },
  {
    name: 'mcp',
    match: (p) =>
      under('packages/mcp/src')(p) ||
      under('packages/mcp-runtime/src')(p),
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'low', agent_id: 'agent.mcp' },
  },
  {
    name: 'services-domain',
    match: (p) =>
      /^apps\/web\/src\/server\/services\/.*\.service\.ts$/.test(p) ||
      p === 'apps/web/src/server/services',
    verdict: { tier: 'sonnet', complexity: 'medium', fan_out: 'high', agent_id: 'agent.services-domain' },
  },
];

export const DEFAULT_VERDICT = {
  tier: 'sonnet',
  complexity: 'medium',
  fan_out: 'medium',
  agent_id: 'agent.services-domain',
};

/**
 * Classify a single path using the first matching rule.
 * Returns { ...verdict, rule } so callers can audit which rule fired.
 */
export function classify(path) {
  for (const r of RULES) {
    if (r.match(path)) return { ...r.verdict, rule: r.name };
  }
  return { ...DEFAULT_VERDICT, rule: 'default' };
}

/**
 * Post-classification SLOC adjustment.
 *   - Big sonnet module (SLOC > 8000) → opus.
 *   - Tiny sonnet module (SLOC < 200, no public surface) → haiku.
 */
export function adjustForSloc(verdict, sloc, { exportsCrossModule = true } = {}) {
  if (verdict.tier === 'sonnet' && sloc > 8000) {
    return { ...verdict, tier: 'opus', _adjusted: 'sloc>8000' };
  }
  if (verdict.tier === 'sonnet' && sloc < 200 && !exportsCrossModule) {
    return { ...verdict, tier: 'haiku', _adjusted: 'sloc<200' };
  }
  return verdict;
}

/**
 * Apply frontmatter overrides. Any present key wins over the heuristic verdict.
 */
export function applyOverride(verdict, override) {
  if (!override || typeof override !== 'object') return verdict;
  const out = { ...verdict };
  for (const k of ['tier', 'complexity', 'fan_out', 'agent_id']) {
    if (override[k] !== undefined && override[k] !== null) out[k] = override[k];
  }
  if (override.skip === true) out.skip = true;
  if (override.id) out.id = override.id;
  if (Array.isArray(override.depends_on)) out.depends_on = override.depends_on;
  if (Array.isArray(override.owns)) out.owns = override.owns;
  return out;
}
