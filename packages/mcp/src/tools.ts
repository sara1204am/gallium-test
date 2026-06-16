import * as fs from 'fs';
import * as path from 'path';

// Resolve workspace root: packages/mcp/ → ../../ (monorepo root)
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..');
const LEGACY_FRONTEND = path.resolve(WORKSPACE_ROOT, '..', 'zn45-frontend-demo');
const LEGACY_BACKEND = path.resolve(WORKSPACE_ROOT, '..', 'zn45-backend-demo');
const AGENTS_ROOT = path.join(WORKSPACE_ROOT, 'AGENTS.md');
const RULES_DIR = path.join(WORKSPACE_ROOT, 'apps', 'web', '.claude', 'rules');

function readFileSafe(p: string): string {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

/**
 * Resolve `input` (a relative sub-path or absolute path) against `base` and
 * guarantee the result stays inside `base`. Returns `null` for any path that
 * escapes the base directory (e.g. via `../` traversal or an absolute path
 * pointing elsewhere). Use this for every path derived from a tool argument
 * before touching the filesystem.
 */
function resolveWithin(base: string, input: string): string | null {
  const baseResolved = path.resolve(base); // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  const candidate = path.resolve(baseResolved, input); // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  const rel = path.relative(baseResolved, candidate);
  if (rel === '') return candidate; // input resolved to the base itself
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return candidate;
}

function listRuleFiles(): string[] {
  try {
    // `RULES_DIR` is a fixed constant and `f` is a directory entry name read
    // from disk — neither is user input, so no path traversal is possible.
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
    return fs.readdirSync(RULES_DIR).map((f: string) => path.join(RULES_DIR, f));
  } catch { return []; }
}

function matchingRules(filePath: string): string[] {
  const ruleFiles = listRuleFiles();
  // Return all rules whose filename is suggestive given the path
  const segments = filePath.toLowerCase().split(path.sep);
  return ruleFiles.filter((r) => {
    const name = path.basename(r, '.md').toLowerCase();
    return segments.some((seg) => seg.includes(name) || name.split('-').some((part: string) => seg.includes(part)));
  });
}

// ─── ga10_context ─────────────────────────────────────────────────────────────

export interface ContextResult {
  filePath: string;
  agentsMd: string;
  matchingRules: Array<{ path: string; content: string }>;
}

export function ga10Context(filePath: string): ContextResult {
  const agentsMd = readFileSafe(AGENTS_ROOT);
  const rules = matchingRules(filePath).map((p) => ({ path: p, content: readFileSafe(p) }));
  return { filePath, agentsMd, matchingRules: rules };
}

// ─── ga10_validate ────────────────────────────────────────────────────────────

export interface Violation {
  rule: string;
  message: string;
  line?: number;
}

export interface ValidateResult {
  filePath: string;
  violations: Violation[];
}

const VIOLATION_CHECKS: Array<{ rule: string; pattern: RegExp; message: string }> = [
  { rule: 'no-hardcoded-strings', pattern: /"[A-Z][a-zA-Z ]{4,}"/, message: 'Possible hardcoded user-visible string — use useTranslations()' },
  { rule: 'no-any-type',          pattern: /: any(?:\b|;|,|\))/, message: 'Avoid `any` type — add a comment with reason if unavoidable' },
  { rule: 'no-console-log',       pattern: /console\.log\(/, message: 'Replace console.log with pino logger' },
];

export function ga10Validate(filePath: string): ValidateResult {
  // Confine the target to the web `src/` tree; reject traversal/absolute escapes.
  const srcRoot = path.join(WORKSPACE_ROOT, 'apps', 'web', 'src');
  const absPath = path.isAbsolute(filePath)
    ? resolveWithin(srcRoot, path.relative(srcRoot, filePath))
    : resolveWithin(srcRoot, filePath);
  if (!absPath) return { filePath, violations: [] };
  const content = readFileSafe(absPath);
  const lines = content.split('\n');
  const violations: Violation[] = [];
  for (const { rule, pattern, message } of VIOLATION_CHECKS) {
    lines.forEach((line, i) => {
      if (pattern.test(line)) {
        violations.push({ rule, message, line: i + 1 });
      }
    });
  }
  return { filePath, violations };
}

// ─── ga10_get_legacy ──────────────────────────────────────────────────────────

export interface LegacyResult {
  module: string;
  angularFiles: Array<{ path: string; content: string }>;
  fastifyFiles: Array<{ path: string; content: string }>;
}

function findLegacyFiles(baseDir: string, moduleName: string): Array<{ path: string; content: string }> {
  const results: Array<{ path: string; content: string }> = [];
  if (!fs.existsSync(baseDir)) return results;
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      // `dir`/`entry.name` come from walking a fixed `baseDir` root (LEGACY_*),
      // and every segment is a real directory entry read from disk — not user
      // input — so no path-traversal sink exists here.
      // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase().includes(moduleName.toLowerCase())) {
          // Collect all files in this directory
          fs.readdirSync(full, { withFileTypes: true })
            .filter((e: fs.Dirent) => e.isFile())
            // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
            .forEach((e: fs.Dirent) => {
              results.push({ path: path.join(full, e.name), content: readFileSafe(path.join(full, e.name)) }); // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
            });
        } else {
          walk(full);
        }
      } else if (entry.isFile() && entry.name.toLowerCase().includes(moduleName.toLowerCase())) {
        results.push({ path: full, content: readFileSafe(full) });
      }
    }
  };
  try { walk(baseDir); } catch { /* ignore */ }
  return results.slice(0, 10); // cap at 10 files
}

export function ga10GetLegacy(moduleName: string): LegacyResult {
  return {
    module: moduleName,
    angularFiles: findLegacyFiles(path.join(LEGACY_FRONTEND, 'src'), moduleName),
    fastifyFiles: findLegacyFiles(path.join(LEGACY_BACKEND, 'src'), moduleName),
  };
}

// ─── ga10_schema ─────────────────────────────────────────────────────────────

const SCHEMA_PATH = path.join(WORKSPACE_ROOT, 'apps', 'web', 'prisma', 'schema.prisma');

// Maps Prisma field types to their Zod equivalents
const PRISMA_TO_ZOD: Record<string, string> = {
  String: 'z.string()',
  Int: 'z.number().int()',
  Float: 'z.number()',
  Boolean: 'z.boolean()',
  DateTime: 'z.date()',
  Json: 'z.record(z.unknown())',
  Bytes: 'z.instanceof(Buffer)',
};

export interface SchemaField {
  name: string;
  prismaType: string;
  zodType: string;
  optional: boolean;
  isVector: boolean;
  attributes: string[];
}

export interface SchemaResult {
  model: string;
  found: boolean;
  rawBlock: string;
  fields: SchemaField[];
  zodSchema: string;
  vectorFields: string[];
}

export function ga10Schema(modelName: string): SchemaResult {
  const content = readFileSafe(SCHEMA_PATH);
  // Match model block (greedy until next model/enum or EOF). Escape the
  // caller-supplied model name so it is matched literally (no regex injection,
  // no ReDoS); the surrounding pattern is linear.
  const escapedModel = modelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const modelRe = new RegExp(`model\\s+${escapedModel}\\s*\\{([^}]*)\\}`, 's');
  const match = content.match(modelRe);
  if (!match) return { model: modelName, found: false, rawBlock: '', fields: [], zodSchema: '', vectorFields: [] };

  const rawBlock = match[0];
  const body = match[1];
  const fields: SchemaField[] = [];
  const vectorFields: string[] = [];

  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('@')) continue;
    // field line: name  Type  @attributes...
    const fieldMatch = trimmed.match(/^(\w+)\s+([\w\[\]?]+)(.*)/);
    if (!fieldMatch) continue;

    const [, name, typeRaw, rest] = fieldMatch;
    const optional = typeRaw.endsWith('?');
    const baseType = typeRaw.replace(/[?\[\]]/g, '');
    const isArray = typeRaw.includes('[]');
    const isVector = rest.includes('@db.') && rest.toLowerCase().includes('vector');
    const attrs = (rest.match(/@[\w.]+(\([^)]*\))?/g) ?? []).map((a: string) => a.trim());

    if (isVector) vectorFields.push(name);

    let zodBase = PRISMA_TO_ZOD[baseType] ?? 'z.unknown()';
    if (isArray) zodBase = `z.array(${zodBase})`;
    const zodType = optional ? `${zodBase}.optional()` : zodBase;

    fields.push({ name, prismaType: typeRaw, zodType, optional, isVector, attributes: attrs });
  }

  const zodLines = fields
    .filter((f) => !f.name.startsWith('@@') && PRISMA_TO_ZOD[f.prismaType.replace(/[?\[\]]/g, '')])
    .map((f) => `  ${f.name}: ${f.zodType},`);
  const zodSchema = `z.object({\n${zodLines.join('\n')}\n})`;

  return { model: modelName, found: true, rawBlock, fields, zodSchema, vectorFields };
}

// ─── ga10_api_inventory ───────────────────────────────────────────────────────

const API_INVENTORY_PATH = path.join(WORKSPACE_ROOT, 'docs', 'API_INVENTORY.md');

export interface ApiInventoryRow {
  module: string;
  status: string;
  tier: string;
  nextDest: string;
  notes: string;
}

export interface ApiInventoryResult {
  query: string;
  rows: ApiInventoryRow[];
}

export function ga10ApiInventory(moduleName: string): ApiInventoryResult {
  const content = readFileSafe(API_INVENTORY_PATH);
  const rows: ApiInventoryRow[] = [];
  const q = moduleName.toLowerCase().replace(/[/\\]/g, '');

  for (const line of content.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
    if (cells.length < 4) continue;
    const [module, status, tier, nextDest, ...rest] = cells;
    if (!module || module.startsWith('-') || module.toLowerCase() === 'module') continue;
    const moduleClean = module.replace(/[`*]/g, '').toLowerCase();
    if (moduleClean.includes(q) || q.includes(moduleClean.replace(/[/\\]/g, ''))) {
      rows.push({ module: module.replace(/`/g, ''), status, tier, nextDest, notes: rest.join(' | ') });
    }
  }
  return { query: moduleName, rows };
}

// ─── ga10_search_codebase ─────────────────────────────────────────────────────

export interface SearchSnippet {
  file: string;
  line: number;
  text: string;
  score: number;
}

export interface SearchResult {
  query: string;
  total: number;
  snippets: SearchSnippet[];
}

export function ga10SearchCodebase(query: string, maxResults = 20): SearchResult {
  const srcDir = path.join(WORKSPACE_ROOT, 'apps', 'web', 'src');
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const snippets: SearchSnippet[] = [];

  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      // Walking a fixed `srcDir` root; `entry.name` is a real on-disk entry, not
      // user input — no path-traversal sink.
      // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        walk(full);
      } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        const content = readFileSafe(full);
        const lines = content.split('\n');
        lines.forEach((lineText, idx) => {
          const lower = lineText.toLowerCase();
          const score = terms.reduce((s, t) => s + (lower.includes(t) ? 1 : 0), 0);
          if (score > 0) {
            snippets.push({
              file: path.relative(WORKSPACE_ROOT, full),
              line: idx + 1,
              text: lineText.trim().slice(0, 160),
              score,
            });
          }
        });
      }
    }
  };

  walk(srcDir);
  snippets.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  return { query, total: snippets.length, snippets: snippets.slice(0, maxResults) };
}

// ─── ga10_run_skill ──────────────────────────────────────────────────────────

const SKILLS_DIR = path.join(WORKSPACE_ROOT, '.claude', 'skills');
const TEMPLATES_DIR = path.join(WORKSPACE_ROOT, '_templates');

export interface RunSkillResult {
  skill: string;
  args: Record<string, string>;
  skillMd: string;
  generatedFiles: Array<{ path: string; content: string }>;
  notes: string;
}

function toPascalCase(s: string): string {
  return s.replace(/(^|[-_])(\w)/g, (_, __, c: string) => c.toUpperCase());
}
function toCamelCase(s: string): string {
  const p = toPascalCase(s);
  return p.charAt(0).toLowerCase() + p.slice(1);
}
function toKebabCase(s: string): string {
  return s.replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`).replace(/^-/, '');
}
function toPlural(s: string): string {
  if (s.endsWith('s') || s.endsWith('x') || s.endsWith('z')) return s; // treat as already plural
  if (s.endsWith('y') && !/[aeiou]y$/i.test(s)) return `${s.slice(0, -1)}ies`;
  if (s.endsWith('ch') || s.endsWith('sh')) return `${s}es`;
  return `${s}s`;
}

function generateNewModule(name: string): Array<{ path: string; content: string }> {
  const pascal = toPascalCase(name);
  const camel = toCamelCase(name);
  const kebab = toKebabCase(name);
  const plural = toPlural(kebab);
  const pluralCamel = toCamelCase(plural);

  const repoTemplate = readFileSafe(path.join(TEMPLATES_DIR, 'repository.template.ts'));
  const serviceTemplate = readFileSafe(path.join(TEMPLATES_DIR, 'service.template.ts'));
  const routeTemplate = readFileSafe(path.join(TEMPLATES_DIR, 'route-handler.template.ts'));

  function fillTemplate(t: string): string {
    return t
      .replace(/\{\{EntityName\}\}/g, pascal)
      .replace(/\{\{entityName\}\}/g, camel)
      .replace(/\{\{entity-name\}\}/g, kebab)
      .replace(/\{\{entities\}\}/g, plural)
      .replace(/\{\{entitiesName\}\}/g, pluralCamel);
  }

  return [
    {
      path: `apps/web/src/server/repositories/${kebab}.repository.ts`,
      content: repoTemplate ? fillTemplate(repoTemplate) : `import type { PrismaClient } from '@prisma/client';\n\nexport async function findAll${pascal}(prisma: PrismaClient) {\n  return prisma.${camel}.findMany();\n}\n`,
    },
    {
      path: `apps/web/src/server/services/${kebab}.service.ts`,
      content: serviceTemplate ? fillTemplate(serviceTemplate) : `import type { RequestContext } from '@/server/http/context';\n\nexport async function list${pascal}(ctx: RequestContext) {\n  return [];\n}\n`,
    },
    {
      path: `apps/web/src/app/api/${plural}/route.ts`,
      content: routeTemplate ? fillTemplate(routeTemplate) : `import { NextResponse, type NextRequest } from 'next/server';\nimport { requireAuth } from '@/server/http/with-auth';\nimport { buildContext, extractIp } from '@/server/http/context';\nimport { json } from '@/server/http/response';\n\nexport const runtime = 'nodejs';\n\nexport async function GET(req: NextRequest) {\n  const ctx = buildContext({ ip: extractIp(req) });\n  await requireAuth(req);\n  return json([]);\n}\n`,
    },
    {
      path: `apps/web/src/app/(dashboard)/${plural}/page.tsx`,
      content: `import Link from 'next/link';\n\nexport const dynamic = 'force-dynamic';\n\nexport default function ${pascal}ListPage() {\n  return (\n    <main style={{ maxWidth: 1200, margin: '0 auto', padding: '24px' }}>\n      <header>\n        <p><Link href="/">Gallium</Link> / ${pascal}</p>\n        <h1>${pascal}</h1>\n      </header>\n      {/* TODO: <${pascal}Client /> */}\n    </main>\n  );\n}\n`,
    },
    {
      path: `apps/web/src/app/(dashboard)/${plural}/[id]/page.tsx`,
      content: `export const dynamic = 'force-dynamic';\n\nexport default function ${pascal}DetailPage({ params }: { params: { id: string } }) {\n  return <main><h1>${pascal} {params.id}</h1></main>;\n}\n`,
    },
    {
      path: `apps/web/src/app/(dashboard)/${plural}/loading.tsx`,
      content: `export default function Loading() {\n  return <p style={{ padding: 24, color: 'var(--color-muted)' }}>Loading…</p>;\n}\n`,
    },
    {
      path: `apps/web/src/app/(dashboard)/${plural}/error.tsx`,
      content: `'use client';\nexport default function Error({ reset }: { reset: () => void }) {\n  return <div><p>Error loading ${pascal}.</p><button onClick={reset}>Retry</button></div>;\n}\n`,
    },
    {
      path: `apps/web/src/stories/${pascal}.stories.tsx`,
      content: `import type { Meta, StoryObj } from '@storybook/react';\n\nconst meta: Meta = { title: '${pascal}', tags: ['autodocs'] };\nexport default meta;\n\nexport const Default: StoryObj = { render: () => <p>${pascal} placeholder</p> };\n`,
    },
    {
      path: `apps/web/src/server/services/${kebab}.service.test.ts`,
      content: `import { describe, it, expect } from 'vitest';\n\ndescribe('${pascal}Service', () => {\n  it('placeholder', () => { expect(true).toBe(true); });\n});\n`,
    },
    {
      path: `apps/web/src/app/(dashboard)/${plural}/AGENTS.md`,
      content: `# ${pascal} Module\n\nThis module manages ${pascal} entities.\n\n## Relevant rules\n\n- server-layer.md\n- react-patterns.md\n- auth-acl.md\n`,
    },
  ];
}

function generatePortRoute(legacyFilePath: string): Array<{ path: string; content: string }> {
  const legacyContent = readFileSafe(legacyFilePath);
  const skillMd = readFileSafe(path.join(SKILLS_DIR, 'port-fastify-route', 'SKILL.md'));
  // Return a stub that embeds legacy source for the AI to translate
  return [
    {
      path: '__port_context__.md',
      content: `# Port Fastify Route\n\n## SKILL\n${skillMd}\n\n## LEGACY SOURCE: ${legacyFilePath}\n\`\`\`typescript\n${legacyContent}\n\`\`\`\n\nGenerate the Next.js Route Handler following the SKILL steps above.`,
    },
  ];
}

export function ga10RunSkill(skillName: string, args: Record<string, string>): RunSkillResult {
  // Confine the skill lookup to SKILLS_DIR; reject traversal/absolute escapes.
  const skillDir = resolveWithin(SKILLS_DIR, skillName);
  const skillMd = skillDir ? readFileSafe(path.join(skillDir, 'SKILL.md')) : ''; // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  if (!skillMd) {
    return { skill: skillName, args, skillMd: `Skill '${skillName}' not found. Available: ${fs.readdirSync(SKILLS_DIR).join(', ')}`, generatedFiles: [], notes: '' };
  }

  let generatedFiles: Array<{ path: string; content: string }> = [];
  let notes = '';

  if (skillName === 'new-module' && args.name) {
    generatedFiles = generateNewModule(args.name);
    notes = `Generated ${generatedFiles.length} scaffold files for module '${args.name}'. Write each file to disk to complete the scaffold.`;
  } else if ((skillName === 'port-fastify-route' || skillName === 'port-route') && args.legacyFile) {
    // Legacy demo sources live alongside the workspace (WORKSPACE_ROOT/..).
    // Confine the lookup there and reject any traversal/absolute escape.
    const legacyRoot = path.resolve(WORKSPACE_ROOT, '..');
    const rel = path.isAbsolute(args.legacyFile)
      ? path.relative(legacyRoot, args.legacyFile)
      : args.legacyFile;
    const legacyPath = resolveWithin(legacyRoot, rel);
    if (legacyPath) {
      generatedFiles = generatePortRoute(legacyPath);
      notes = 'Legacy source embedded in __port_context__.md. Have the AI follow the SKILL steps to generate the Route Handler.';
    } else {
      notes = 'Rejected legacyFile path: outside the permitted legacy source root.';
    }
  }

  return { skill: skillName, args, skillMd, generatedFiles, notes };
}

// ─── ga10_doctor ──────────────────────────────────────────────────────────────

export interface DoctorResult {
  ok: boolean;
  violations: Array<ValidateResult & { file: string }>;
}

export function ga10Doctor(): DoctorResult {
  const srcDir = path.join(WORKSPACE_ROOT, 'apps', 'web', 'src');
  if (!fs.existsSync(srcDir)) return { ok: true, violations: [] };
  const allViolations: Array<ValidateResult & { file: string }> = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      // Walking a fixed `srcDir` root; `entry.name` is a real on-disk entry, not
      // user input — no path-traversal sink.
      // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name !== 'node_modules') { walk(full); continue; }
      if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        const result = ga10Validate(full);
        if (result.violations.length > 0) {
          allViolations.push({ ...result, file: full });
        }
      }
    }
  };
  walk(srcDir);
  return { ok: allViolations.length === 0, violations: allViolations };
}
