// Loads the component-discovery configuration.
// Convention-first (RF-02): built-in defaults discover everything automatically.
// Optional `ai.config.json` at the repo root overrides/extends them (RNF-04).

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * Built-in defaults. Each component type declares WHERE to find components and
 * HOW to derive their one-line description. Adding a new type (e.g. "plugin")
 * is a single array entry here or in ai.config.json — no code change needed.
 */
export const DEFAULT_CONFIG = {
  stateFile: '.ai-start-state.json',
  reportDir: '.', // default export dir (project root); the export prompt can override per run.
  componentTypes: [
    {
      type: 'skill',
      source: { kind: 'glob', pattern: '.claude/skills/*/SKILL.md' },
      descriptionFrom: 'frontmatter.description',
    },
    {
      type: 'agent',
      source: {
        kind: 'manifest',
        path: 'scripts/orchestration/manifest.json',
        select: 'depends_on.empty',
      },
      descriptionFrom: 'responsibilities[0]',
    },
    {
      type: 'sub-agent',
      source: {
        kind: 'manifest',
        path: 'scripts/orchestration/manifest.json',
        select: 'depends_on.nonEmpty',
      },
      descriptionFrom: 'responsibilities[0]',
    },
  ],
};

/**
 * Load and merge `ai.config.json` (if present) over DEFAULT_CONFIG.
 * A provided `componentTypes` array fully replaces the default list so users
 * stay in control of discovery; scalar keys are shallow-merged.
 * @param {string} rootDir repo root
 * @returns {Promise<typeof DEFAULT_CONFIG>}
 */
export async function loadConfig(rootDir) {
  const configPath = resolve(rootDir, 'ai.config.json');
  let userConfig = {};
  try {
    userConfig = JSON.parse(await readFile(configPath, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw new Error(`Invalid ai.config.json: ${err.message}`);
    }
  }
  return {
    ...DEFAULT_CONFIG,
    ...userConfig,
    componentTypes:
      Array.isArray(userConfig.componentTypes) && userConfig.componentTypes.length > 0
        ? userConfig.componentTypes
        : DEFAULT_CONFIG.componentTypes,
  };
}
