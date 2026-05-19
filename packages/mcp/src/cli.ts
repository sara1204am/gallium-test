#!/usr/bin/env node
import { ga10Context, ga10Validate, ga10Doctor, ga10GetLegacy, ga10Schema, ga10ApiInventory, ga10SearchCodebase, ga10RunSkill } from './tools';
import * as fs from 'fs';
import * as path from 'path';

const [, , command, ...args] = process.argv;

function printContextResult(filePath: string) {
  const result = ga10Context(filePath);
  const rulesSummary = result.matchingRules
    .map((r) => `=== ${r.path} ===\n${r.content}`)
    .join('\n\n');
  console.log(`# AGENTS.md\n${result.agentsMd}\n\n# Matching rules for ${filePath}\n${rulesSummary || '(no specific rules matched)'}`);
}

switch (command) {
  case 'context': {
    const filePath = args[0];
    if (!filePath) { console.error('Usage: ga10 context <filePath>'); process.exit(1); }
    printContextResult(filePath);
    break;
  }
  case 'validate': {
    const filePath = args[0];
    if (!filePath) { console.error('Usage: ga10 validate <filePath>'); process.exit(1); }
    const result = ga10Validate(filePath);
    console.log(JSON.stringify(result, null, 2));
    if (result.violations.length > 0) process.exit(1);
    break;
  }
  case 'doctor': {
    const result = ga10Doctor();
    if (result.ok) {
      console.log('ga10 doctor: OK — no violations found.');
    } else {
      for (const v of result.violations) {
        console.error(`\n${v.file}:`);
        for (const viol of v.violations) {
          console.error(`  line ${viol.line ?? '?'}: [${viol.rule}] ${viol.message}`);
        }
      }
      console.error(`\nga10 doctor: ${result.violations.reduce((s, v) => s + v.violations.length, 0)} violation(s) found.`);
      process.exit(1);
    }
    break;
  }
  case 'legacy': {
    const moduleName = args[0];
    if (!moduleName) { console.error('Usage: ga10 legacy <moduleName>'); process.exit(1); }
    const result = ga10GetLegacy(moduleName);
    console.log(JSON.stringify(result, null, 2));
    break;
  }
  case 'schema': {
    const modelName = args[0];
    if (!modelName) { console.error('Usage: ga10 schema <ModelName>'); process.exit(1); }
    const result = ga10Schema(modelName);
    if (!result.found) { console.error(`Model '${modelName}' not found in schema.prisma.`); process.exit(1); }
    console.log(`## Prisma model: ${result.model}\n`);
    console.log('```prisma\n' + result.rawBlock + '\n```\n');
    console.log('## Zod schema\n```typescript\n' + result.zodSchema + '\n```');
    if (result.vectorFields.length > 0) console.log('\n## pgvector columns\n' + result.vectorFields.map((f) => `- ${f}`).join('\n'));
    break;
  }
  case 'inventory': {
    const moduleName = args[0];
    if (!moduleName) { console.error('Usage: ga10 inventory <moduleName>'); process.exit(1); }
    const result = ga10ApiInventory(moduleName);
    if (result.rows.length === 0) { console.error(`No inventory entry found for '${moduleName}'.`); process.exit(1); }
    console.log(JSON.stringify(result.rows, null, 2));
    break;
  }
  case 'search': {
    const query = args.join(' ');
    if (!query) { console.error('Usage: ga10 search <query terms>'); process.exit(1); }
    const result = ga10SearchCodebase(query);
    for (const s of result.snippets) console.log(`${s.file}:${s.line}\t${s.text}`);
    console.log(`\n(${result.snippets.length} of ${result.total} hits)`);
    break;
  }
  case 'new': {
    // ga10 new module <name>
    const subCmd = args[0];
    const name = args[1];
    if (subCmd !== 'module' || !name) { console.error('Usage: ga10 new module <name>'); process.exit(1); }
    const result = ga10RunSkill('new-module', { name });
    const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..');
    let written = 0;
    for (const f of result.generatedFiles) {
      const absPath = path.join(WORKSPACE_ROOT, f.path);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      if (!fs.existsSync(absPath)) {
        fs.writeFileSync(absPath, f.content, 'utf8');
        console.log(`  created  ${f.path}`);
        written++;
      } else {
        console.log(`  exists   ${f.path} (skipped)`);
      }
    }
    console.log(`\n✓ ${written} files created for module '${name}'.`);
    break;
  }
  case 'port': {
    // ga10 port route <legacyFilePath>
    const subCmd = args[0];
    const legacyFile = args[1];
    if (subCmd !== 'route' || !legacyFile) { console.error('Usage: ga10 port route <legacyFilePath>'); process.exit(1); }
    const result = ga10RunSkill('port-fastify-route', { legacyFile });
    console.log(result.skillMd);
    if (result.generatedFiles.length > 0) {
      for (const f of result.generatedFiles) console.log(`\n---\n${f.content}`);
    }
    break;
  }
  default:
    console.log('Usage: ga10 <context|validate|doctor|legacy|schema|inventory|search|new|port> [args]');
    process.exit(1);
}
