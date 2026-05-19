#!/usr/bin/env node
// @ts-nocheck — MCP SDK Zod schema inference creates type chains too deep for tsc (TS2589).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ga10Context, ga10Validate, ga10GetLegacy, ga10Doctor, ga10Schema, ga10ApiInventory, ga10SearchCodebase, ga10RunSkill } from './tools';

const server = new McpServer({
  name: 'ga10-mcp',
  version: '0.1.0',
});

server.tool(
  'ga10_context',
  'Returns the AGENTS.md chain and matching .claude/rules files for a given source path.',
  { filePath: z.string().describe('Relative or absolute path to the source file') },
  async ({ filePath }) => {
    const result = ga10Context(filePath);
    const rulesSummary = result.matchingRules
      .map((r) => `=== ${r.path} ===\n${r.content}`)
      .join('\n\n');
    const text = `# AGENTS.md\n${result.agentsMd}\n\n# Matching rules for ${filePath}\n${rulesSummary || '(no specific rules matched)'}`;
    return { content: [{ type: 'text', text }] };
  },
);

server.tool(
  'ga10_validate',
  'Runs static rule checks on a source file and returns a structured violation report.',
  { filePath: z.string().describe('Relative or absolute path to the source file') },
  async ({ filePath }) => {
    const result = ga10Validate(filePath);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  'ga10_get_legacy',
  'Returns the Angular component and Fastify route source for a named legacy module.',
  { moduleName: z.string().describe('Legacy module name (e.g. "alerts", "beneficiary")') },
  async ({ moduleName }) => {
    const result = ga10GetLegacy(moduleName);
    const lines: string[] = [`# Legacy source for: ${moduleName}`];
    if (result.angularFiles.length > 0) {
      lines.push('\n## Angular (frontend)');
      for (const f of result.angularFiles) lines.push(`\n### ${f.path}\n\`\`\`\n${f.content}\n\`\`\``);
    } else {
      lines.push('\n## Angular: (no files found)');
    }
    if (result.fastifyFiles.length > 0) {
      lines.push('\n## Fastify (backend)');
      for (const f of result.fastifyFiles) lines.push(`\n### ${f.path}\n\`\`\`\n${f.content}\n\`\`\``);
    } else {
      lines.push('\n## Fastify: (no files found)');
    }
    return { content: [{ type: 'text', text: lines.join('\n') }] };
  },
);

server.tool(
  'ga10_doctor',
  'Scans all TypeScript files in apps/web/src for rule violations and returns a structured report.',
  {},
  async () => {
    const result = ga10Doctor();
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  'ga10_schema',
  'Returns the Prisma model definition, inferred Zod schema, and pgvector column names for a given model.',
  { modelName: z.string().describe('Prisma model name (PascalCase or snake_case, e.g. "beneficiary" or "Beneficiary")') },
  async ({ modelName }) => {
    const result = ga10Schema(modelName);
    if (!result.found) return { content: [{ type: 'text', text: `Model '${modelName}' not found in schema.prisma.` }] };
    const text = [
      `# Prisma model: ${result.model}`,
      '```prisma',
      result.rawBlock,
      '```',
      '',
      `## Inferred Zod schema`,
      '```typescript',
      result.zodSchema,
      '```',
      '',
      result.vectorFields.length > 0
        ? `## pgvector columns\n${result.vectorFields.map((f) => `- \`${f}\``).join('\n')}`
        : '## pgvector columns\n(none)',
    ].join('\n');
    return { content: [{ type: 'text', text }] };
  },
);

server.tool(
  'ga10_api_inventory',
  'Returns the API_INVENTORY.md row(s) for a named legacy module, showing status, tier, and Next.js destination.',
  { moduleName: z.string().describe('Module name to look up (e.g. "beneficiary", "dms", "alerts")') },
  async ({ moduleName }) => {
    const result = ga10ApiInventory(moduleName);
    if (result.rows.length === 0) return { content: [{ type: 'text', text: `No inventory entry found for '${moduleName}'.` }] };
    const lines = result.rows.map((r) =>
      `| ${r.module} | ${r.status} | ${r.tier} | ${r.nextDest} | ${r.notes} |`,
    );
    const text = `# API Inventory: ${moduleName}\n\n| Module | Status | Tier | Next.js destination | Notes |\n|---|---|---|---|---|\n${lines.join('\n')}`;
    return { content: [{ type: 'text', text }] };
  },
);

server.tool(
  'ga10_search_codebase',
  'Searches apps/web/src for files matching the query terms. Returns up to 20 ranked file+line snippets.',
  {
    query: z.string().describe('Space-separated search terms (e.g. "beneficiary office filter")'),
    maxResults: z.number().int().positive().default(20).optional(),
  },
  async ({ query, maxResults }) => {
    const result = ga10SearchCodebase(query, maxResults ?? 20);
    if (result.snippets.length === 0) return { content: [{ type: 'text', text: `No results for '${query}'.` }] };
    const lines = result.snippets.map((s) => `${s.file}:${s.line} (score ${s.score})\n  ${s.text}`);
    const text = `# Search: "${query}" — ${result.total} total hits (showing ${result.snippets.length})\n\n${lines.join('\n\n')}`;
    return { content: [{ type: 'text', text }] };
  },
);

server.tool(
  'ga10_run_skill',
  'Returns the SKILL.md for a skill and optionally generates scaffold files (new-module) or port context (port-fastify-route).',
  {
    skillName: z.string().describe('Skill name (e.g. "new-module", "add-api-endpoint", "port-fastify-route")'),
    name: z.string().optional().describe('Module name for new-module skill'),
    legacyFile: z.string().optional().describe('Path to legacy Fastify route file for port-fastify-route skill'),
  },
  async ({ skillName, name, legacyFile }) => {
    const result = ga10RunSkill(skillName, { ...(name ? { name } : {}), ...(legacyFile ? { legacyFile } : {}) });
    const sections: string[] = [`# Skill: ${result.skill}`, '', result.skillMd];
    if (result.notes) sections.push('', `## Notes\n${result.notes}`);
    if (result.generatedFiles.length > 0) {
      sections.push('', '## Generated files');
      for (const f of result.generatedFiles) {
        sections.push(`\n### ${f.path}\n\`\`\`typescript\n${f.content}\n\`\`\``);
      }
    }
    return { content: [{ type: 'text', text: sections.join('\n') }] };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((e) => {
  process.stderr.write(`ga10-mcp error: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
