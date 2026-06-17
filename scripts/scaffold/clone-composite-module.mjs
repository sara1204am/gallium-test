#!/usr/bin/env node
// clone-composite-module — scaffold a whole feature module (parent + 1-N child)
// by cloning the `beneficiaries` module and generating the child entity.
//
// Driven by the `new-composite-module` skill. The mechanical, deterministic half
// of the job: file-tree clone with token substitution + child file generation.
// The cross-cutting wiring that is NOT safe find/replace (Prisma models, nav,
// i18n, Casbin seed) stays a guided step the skill performs afterwards.
//
// Usage:
//   node scripts/scaffold/clone-composite-module.mjs --spec <spec.json> [--dry-run] [--force] [--skip-tests]
//
// --dry-run    print the planned writes, touch nothing
// --force      overwrite if a destination already exists (default: abort)
// --skip-tests do not clone *.test.ts / *.test.tsx files from the parent tree
//
// See scripts/scaffold/README.md for the spec.json shape.

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const WEB = join(ROOT, 'apps/web/src');
const TEMPLATES = join(ROOT, '_templates');

// ── args ──────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const DRY = flag('--dry-run');
const FORCE = flag('--force');
const SKIP_TESTS = flag('--skip-tests');
const specPath = opt('--spec');
if (!specPath) { console.error('error: --spec <spec.json> is required'); process.exit(2); }

const spec = JSON.parse(await readFile(resolve(specPath), 'utf8'));
const P = spec.parent; // { Name, name, plural, Plural }
const C = spec.child;  // { Name, name, plural, model, kebab, idParam, i18n, fields[] }
P.Plural = P.Plural || P.Name + 's';

// ── token maps ──────────────────────────────────────────────────────────────
// Parent clone: literal beneficiary→entity swaps. Order matters (plural before
// singular so "beneficiaries" is never half-rewritten; case-specific entries are
// distinct strings so they don't collide).
const CLONE = [
  ['Beneficiaries', P.Plural],
  ['beneficiaries', P.plural],
  ['Beneficiary', P.Name],
  ['beneficiary', P.name],
];
const applyClone = (s) => CLONE.reduce((acc, [from, to]) => acc.split(from).join(to), s);

// ── helpers ───────────────────────────────────────────────────────────────
const planned = [];
function planWrite(absPath, content) {
  if (existsSync(absPath) && !FORCE) {
    console.error(`error: destination exists (use --force): ${relative(ROOT, absPath)}`);
    process.exit(1);
  }
  planned.push({ path: absPath, content });
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

function isTest(p) { return /\.test\.tsx?$/.test(p); }

// Clone a parent source tree/file. `srcAbs` → `destAbs` are computed by running
// the clone tokens over the path tail too (renames dirs + files).
async function cloneTree(srcRel) {
  const srcAbs = join(WEB, srcRel);
  if (!existsSync(srcAbs)) { console.warn(`warn: missing source, skipped: ${srcRel}`); return; }
  const isDir = (await stat(srcAbs)).isDirectory();
  const files = isDir ? await walk(srcAbs) : [srcAbs];
  for (const f of files) {
    if (SKIP_TESTS && isTest(f)) continue;
    const relTail = relative(WEB, f);
    const destRel = applyClone(relTail);
    const destAbs = join(WEB, destRel);
    const raw = await readFile(f, 'utf8');
    planWrite(destAbs, applyClone(raw));
  }
}

// ── child entity: field-derived code blocks ────────────────────────────────
const PRISMA_TYPE = { string: 'String', number: 'Int', float: 'Float', boolean: 'Boolean', Date: 'DateTime', json: 'Json' };
const TS_TYPE = { string: 'string', number: 'number', float: 'number', boolean: 'boolean', Date: 'string', json: 'unknown' };

const fields = C.fields;
const primary = fields.find((f) => f.primary) || fields[0];
const secondary = fields.find((f) => f.secondary) || fields[1] || fields[0];
const ind = (n) => ' '.repeat(n);

// string-form → typed-payload coercion (the tab form holds strings; empty
// non-string fields are sent as `undefined` so the zod schema treats them as
// absent rather than a bad value).
function payloadExpr(f) {
  switch (f.type) {
    case 'number':
    case 'float': return `f.${f.name} === '' ? undefined : Number(f.${f.name})`;
    case 'boolean': return `f.${f.name} === 'true'`;
    case 'json': return `f.${f.name} === '' ? undefined : JSON.parse(f.${f.name})`;
    case 'Date': return `f.${f.name} === '' ? undefined : f.${f.name}`;
    default: return `f.${f.name}`; // string
  }
}

function childBlocks() {
  const prismaType = (f) => PRISMA_TYPE[f.type] || 'String';
  const tsType = (f) => TS_TYPE[f.type] || 'string';
  return {
    CHILD_FORM_TYPE: fields.map((f) => `${f.name}: string;`).join(`\n${ind(2)}`),
    CHILD_FORM_TO_PAYLOAD: fields.map((f) => `${f.name}: ${payloadExpr(f)},`).join(`\n${ind(4)}`),
    CHILD_DTO_TO_FORM: fields.map((f) => `${f.name}: r.${f.name} == null ? '' : String(r.${f.name}),`).join(`\n${ind(4)}`),
    CHILD_FIELDS: fields.map((f) => `${f.name.padEnd(12)} ${prismaType(f)}?${f.column && f.column !== f.name ? ` @map("${f.column}")` : ''}`).join(`\n${ind(2)}`),
    CHILD_CREATE_FIELDS: fields.map((f) => `${f.name}: ${f.zod || 'z.string()'}${f.required ? '' : '.nullish()'},`).join(`\n${ind(4)}`),
    CHILD_UPDATE_FIELDS: fields.map((f) => `${f.name}: (${f.zod || 'z.string()'}).optional(),`).join(`\n${ind(4)}`),
    CHILD_SELECT: fields.map((f) => `${f.name}: true,`).join(`\n${ind(2)}`),
    CHILD_ROW_FIELDS: fields.map((f) => `${f.name}: ${tsType(f)} | null;`).join(`\n${ind(2)}`),
    CHILD_CREATE_ARGS: fields.map((f) => `${f.name}: ${tsType(f)} | null;`).join(`\n${ind(4)}`),
    CHILD_UPDATE_ARGS: fields.map((f) => `${f.name}: ${tsType(f)};`).join(`\n${ind(4)}`),
    CHILD_DTO_FIELDS: fields.map((f) => `${f.name}: ${tsType(f)} | null;`).join(`\n${ind(2)}`),
    CHILD_DTO_MAP: fields.map((f) => `${f.name}: row.${f.name},`).join(`\n${ind(4)}`),
    CHILD_CREATE_ASSIGN: fields.map((f) => `${f.name}: input.${f.name} ?? null,`).join(`\n${ind(4)}`),
    CHILD_UPDATE_ASSIGN: fields.map((f) => `${f.name}: input.${f.name},`).join(`\n${ind(4)}`),
    CHILD_TS_FIELDS: fields.map((f) => `${f.name}: ${tsType(f)} | null;`).join(`\n${ind(2)}`),
    CHILD_FORM_INIT: fields.map((f) => `${f.name}: '',`).join(`\n${ind(2)}`),
    CHILD_FORM_INPUTS: fields.map((f) =>
      `<div>\n${ind(12)}<label className="mb-1.5 block text-[13px] font-semibold">{t('field_${f.name}')}</label>\n` +
      `${ind(12)}<InputText value={form.${f.name}} onChange={(e) => setForm({ ...form, ${f.name}: e.target.value })} className="w-full" />\n${ind(10)}</div>`,
    ).join(`\n${ind(10)}`),
    CHILD_PRIMARY: `{r.${primary.name} ?? '—'}`,
    CHILD_SECONDARY: `{r.${secondary.name} ?? ''}`,
  };
}

// Child casing/path tokens shared by every child template.
const CHILD_TOKENS = {
  Parent: P.Name, parent: P.name, parents: P.plural, parent_model: P.name,
  parentId: `${P.name}Id`, parent_id: `${P.name}_id`,
  Child: C.Name, child: C.name, children: C.plural, child_model: C.model,
  childKebab: C.kebab, childIdParam: C.idParam, childI18n: C.i18n,
  childIcon: C.icon || 'pi pi-bookmark', // neutral default; override per entity
};

function fillTemplate(text, extra = {}) {
  const tokens = { ...CHILD_TOKENS, ...extra };
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in tokens ? tokens[k] : m));
}

async function generateChildFile(tmplName, destRel, extra) {
  const text = await readFile(join(TEMPLATES, tmplName), 'utf8');
  // Strip the leading template-doc comment block (lines before the first import / model).
  planWrite(join(WEB, destRel), stripDocHeader(fillTemplate(text, extra)));
}

function stripDocHeader(text) {
  const lines = text.split('\n');
  const firstReal = lines.findIndex((l) => /^(import|'use client'|model |export )/.test(l));
  return firstReal > 0 ? lines.slice(firstReal).join('\n') : text;
}

// ── main ────────────────────────────────────────────────────────────────────
console.log(`\nScaffolding composite module: ${P.Name} (parent) + ${C.Name} (child, 1-N)\n`);

// 1) Clone the parent module tree from beneficiaries.
const PARENT_SOURCES = [
  'app/(dashboard)/beneficiaries',
  'app/(dashboard)/@modal/(.)beneficiaries',
  'app/api/beneficiaries',
  'app/api/admin/beneficiaries',
  'components/beneficiaries',
  'server/repositories/beneficiary.repository.ts',
  'server/repositories/beneficiary-note.repository.ts',
  'server/services/beneficiary.service.ts',
  'server/services/beneficiary-note.service.ts',
  'server/services/beneficiary-history.service.ts',
  'server/services/beneficiary-alert.service.ts',
  'server/services/beneficiary-form.service.ts',
  'server/services/beneficiary-form-response.service.ts',
  'server/http/schemas/beneficiary.ts',
  'server/http/schemas/beneficiary-note.ts',
  'server/http/schemas/beneficiary-form.ts',
  'server/queues/embed-beneficiary.queue.ts',
  'lib/api/beneficiary.ts',
  'lib/api/beneficiary-detail.ts',
];
for (const s of PARENT_SOURCES) await cloneTree(s);

// 2) Generate the child entity files from templates.
const blocks = childBlocks();
await generateChildFile('child-schema.template.ts', `server/http/schemas/${P.name}-${C.name}.ts`, blocks);
await generateChildFile('child-repository.template.ts', `server/repositories/${P.name}-${C.name}.repository.ts`, blocks);
await generateChildFile('child-service.template.ts', `server/services/${P.name}-${C.name}.service.ts`, blocks);
await generateChildFile('child-detail-tab.template.tsx', `app/(dashboard)/${P.plural}/[id]/tabs/${C.Name}sTab.tsx`, blocks);

// child routes: split the dual-file template on @@@FILE markers.
{
  const text = fillTemplate(await readFile(join(TEMPLATES, 'child-route.template.ts'), 'utf8'), blocks);
  const parts = text.split(/^\/\/ @@@FILE: (.+)$/m);
  // parts: [head, path1, body1, path2, body2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    const destRel = parts[i].trim().replace(/^apps\/web\/src\//, '');
    planWrite(join(WEB, destRel), stripDocHeader(parts[i + 1]).replace(/^\n+/, ''));
  }
}

// ── emit ──────────────────────────────────────────────────────────────────
planned.sort((a, b) => a.path.localeCompare(b.path));
console.log(`${planned.length} file(s) ${DRY ? 'would be written' : 'to write'}:\n`);
for (const { path } of planned) console.log(`  ${relative(ROOT, path)}`);

if (DRY) {
  console.log('\n(dry run — nothing written)\n');
  console.log('Next, the skill performs the non-mechanical wiring:');
  console.log('  • Prisma: clone the `beneficiary` model → `' + P.name + '` + add `' + C.model + '` model (child-model template); migrate');
  console.log('  • Detail page: register the <' + C.Name + 'sTab/> in app/(dashboard)/' + P.plural + '/[id]/page.tsx tab array');
  console.log('  • Nav (3 files), i18n namespace + sync, Casbin seed for ' + P.name + ':* and ' + C.name + ':*\n');
  process.exit(0);
}

for (const { path, content } of planned) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, 'utf8');
}
console.log(`\n✓ wrote ${planned.length} files. Run the post-clone wiring steps from the skill next.\n`);
