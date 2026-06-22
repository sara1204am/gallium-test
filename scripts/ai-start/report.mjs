// Markdown report export (RF-06). renderReport is pure; writeReport does the I/O.
// Node stdlib only.

import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

/** Make a string safe to drop into a Markdown table cell. */
function escapeCell(value) {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replaceAll('|', '\\|');
}

/**
 * Render the startup report as a Markdown string. Pure (no I/O).
 * @param {{
 *   t: (key:string, params?:object)=>string,
 *   dateTime: string,
 *   osLabel: string,
 *   components: Array<{id:string,type:string,statusSymbol:string,statusLabel:string,description:string}>,
 *   issues: Array<{id:string,type:string,reason:string}>,
 * }} args
 */
export function renderReport({ t, dateTime, osLabel, components, issues }) {
  const ok = components.filter((c) => c.statusSymbol === '✓').length;
  const error = components.filter((c) => c.statusSymbol === '✗').length;
  const skipped = components.length - ok - error;

  const lines = [];
  lines.push(`# ${t('report.title')}`, '');
  lines.push(`- ${t('report.dateTime')}: ${dateTime}`);
  lines.push(`- ${t('report.os')}: ${osLabel}`, '');

  lines.push(`## ${t('report.componentsHeader')}`, '');
  lines.push(t('summary.counts', { total: components.length, ok, error, skipped }), '');
  lines.push(
    `| ${t('col.name')} | ${t('col.type')} | ${t('col.status')} | ${t('col.description')} |`,
  );
  lines.push('| --- | --- | --- | --- |');
  for (const c of components) {
    lines.push(
      `| ${escapeCell(c.id)} | ${escapeCell(c.type)} | ${c.statusSymbol} ${escapeCell(c.statusLabel)} | ${escapeCell(c.description)} |`,
    );
  }
  lines.push('');

  lines.push(`## ${t('report.issuesHeader')}`, '');
  if (!issues.length) {
    lines.push(t('report.noIssues'));
  } else {
    for (const issue of issues) {
      lines.push(`- ✗ ${issue.id} (${issue.type}): ${issue.reason}`);
    }
  }
  lines.push('');

  return lines.join('\n');
}

/**
 * Write the report to `targetDir` (resolved against rootDir when relative).
 * @returns {Promise<string>} absolute path of the written file
 */
export async function writeReport(rootDir, targetDir, timestamp, content) {
  const dir = isAbsolute(targetDir) ? targetDir : resolve(rootDir, targetDir);
  await mkdir(dir, { recursive: true });
  const filePath = resolve(dir, `ai-start-${timestamp}.md`);
  await writeFile(filePath, content, 'utf8');
  return filePath;
}
