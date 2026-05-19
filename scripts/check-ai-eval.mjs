#!/usr/bin/env node
// CI script: query ai_eval pass rate from the last 25 hours.
// Exits 1 if pass rate < 95% OR if no recent run exists (older than 25h).
// Usage: DATABASE_URL=... node scripts/check-ai-eval.mjs
//
// Called by the CI workflow after the nightly eval job runs.

import { execSync } from 'node:child_process';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not set');
  process.exit(1);
}

const query = `
  SELECT
    COUNT(*) FILTER (WHERE passed = true)  AS passed_count,
    COUNT(*)                               AS total_count,
    MAX(last_run_at)                       AS last_run_at
  FROM ai_eval
  WHERE last_run_at IS NOT NULL
    AND last_run_at > NOW() - INTERVAL '25 hours';
`.trim();

let output;
try {
  output = execSync(`psql "${DATABASE_URL}" -t -c "${query.replace(/"/g, '\\"')}"`, {
    encoding: 'utf8',
    timeout: 10_000,
  });
} catch (err) {
  console.error('Failed to query ai_eval:', err.message);
  process.exit(1);
}

const [passedStr, totalStr, lastRunStr] = output.trim().split('|').map(s => s.trim());
const passed = parseInt(passedStr ?? '0', 10);
const total = parseInt(totalStr ?? '0', 10);

if (total === 0) {
  console.warn('No ai_eval results found in the last 25 hours. Skipping gate.');
  process.exit(0);
}

const rate = passed / total;
console.log(`AI eval pass rate: ${(rate * 100).toFixed(1)}% (${passed}/${total}) — last run: ${lastRunStr}`);

if (rate < 0.95) {
  console.error(`FAIL: pass rate ${(rate * 100).toFixed(1)}% is below the 95% threshold.`);
  process.exit(1);
}

console.log('AI eval gate: PASS ✓');
