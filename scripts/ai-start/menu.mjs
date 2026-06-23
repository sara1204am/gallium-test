// Selective restart menu (RF-05). Lets the user pick active components to
// re-validate. Returns the chosen subset ([] = cancel). Node stdlib + ui helper.

import { stdout } from 'node:process';
import { ask } from '../bootstrap/ui.mjs';

/**
 * @param {import('node:readline/promises').Interface} rl
 * @param {Array<{id,type,description}>} activeComponents
 * @param {(key:string, params?:object)=>string} t
 * @returns {Promise<Array>} selected components ([] if cancelled)
 */
export async function restartMenu(rl, activeComponents, t) {
  if (!activeComponents.length) return [];

  activeComponents.forEach((c, i) => {
    stdout.write(`  ${i + 1}. ${c.id} [${c.type}] — ${c.description || ''}\n`);
  });

  const answer = (await ask(rl, t('restart.prompt'))).trim();
  if (!answer) return [];
  if (answer.toLowerCase() === 'all') return [...activeComponents];

  const picked = new Set();
  for (const part of answer.split(',')) {
    const n = Number.parseInt(part.trim(), 10);
    if (Number.isInteger(n) && n >= 1 && n <= activeComponents.length) {
      picked.add(n - 1);
    }
  }
  return [...picked].sort((a, b) => a - b).map((i) => activeComponents[i]);
}
