#!/usr/bin/env node
// AI Environment Startup (`pnpm ai:start`).
// Discovers AI components (skills / agents / sub-agents), "starts" (validates)
// them, is idempotent across runs, supports selective restart, and can export a
// bilingual Markdown report. Cross-platform, Node stdlib only.
//
// Flags:
//   --lang=en|es     Force language (otherwise prompted; defaults to en non-interactively)
//   --force          Re-validate every component, even already-active ones
//   --restart[=ids]  Jump to the selective-restart flow (optional comma id list)
//   --export[=dir]   Export the report (optional target dir; default = project root)
//   --yes            Non-interactive: accept defaults, no prompts, no export
//   --json           Machine-readable output, fully non-interactive
//   --help           Show usage

import { createInterface } from 'node:readline/promises';
import { stdin, stdout, argv, exit } from 'node:process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { c, banner, ok, error as uiError, warn, info, ask, isTTY } from './bootstrap/ui.mjs';
import { detectOs } from './bootstrap/os.mjs';
import { loadConfig } from './ai-start/config.mjs';
import { discover } from './ai-start/discover.mjs';
import { validateComponent } from './ai-start/validate.mjs';
import { loadState, saveState } from './ai-start/state.mjs';
import { restartMenu } from './ai-start/menu.mjs';
import { renderReport, writeReport } from './ai-start/report.mjs';
import { componentKey, diffComponents } from './ai-start/model.mjs';
import { makeT, normalizeLang, translateReason, SUPPORTED_LANGS } from './ai-start/i18n.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function parseArgs(args) {
  const opts = {
    lang: null,
    force: false,
    restart: false,
    restartIds: null,
    export: false,
    exportDir: null,
    yes: false,
    json: false,
    help: false,
  };
  for (const arg of args) {
    if (arg === '--yes' || arg === '-y') opts.yes = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--restart') opts.restart = true;
    else if (arg.startsWith('--restart=')) {
      opts.restart = true;
      opts.restartIds = arg
        .slice(10)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === '--export') opts.export = true;
    else if (arg.startsWith('--export=')) {
      opts.export = true;
      opts.exportDir = arg.slice(9);
    } else if (arg.startsWith('--lang=')) opts.lang = normalizeLang(arg.slice(7));
  }
  return opts;
}

const STATUS = {
  ok: { symbol: '✓', key: 'start.started' },
  error: { symbol: '✗', key: 'start.error' },
  skipped: { symbol: '•', key: 'start.skipped' },
};

/** Print a left-aligned 4-column table to stdout. */
function printTable(headers, rows) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const fmt = (cells) => cells.map((cell, i) => String(cell).padEnd(widths[i])).join('  ');
  stdout.write(`  ${c.dim}${fmt(headers)}${c.reset}\n`);
  for (const row of rows) stdout.write(`  ${fmt(row)}\n`);
}

function truncate(str, max) {
  const s = String(str || '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function printHelp() {
  stdout.write(
    'Usage: pnpm ai:start [--lang=en|es] [--force] [--restart[=ids]] [--export[=dir]] [--yes] [--json]\n\n' +
      'Discovers and starts the project AI components (skills, agents, sub-agents),\n' +
      'reports their status, and optionally exports a Markdown report.\n',
  );
}

async function resolveLanguage(opts, rl) {
  if (opts.lang) return opts.lang;
  if (opts.yes || opts.json || !isTTY || !rl) return 'en';
  const answer = await ask(rl, makeT('en')('lang.prompt'), 'en');
  return SUPPORTED_LANGS.includes(answer) ? answer : normalizeLang(answer);
}

async function main() {
  const opts = parseArgs(argv.slice(2));
  if (opts.help) {
    printHelp();
    return 0;
  }

  const interactive = isTTY && !opts.yes && !opts.json;
  const rl = interactive ? createInterface({ input: stdin, output: stdout }) : null;

  try {
    const lang = await resolveLanguage(opts, rl);
    const t = makeT(lang);
    if (!opts.json) banner(t('banner.title'));

    // 1. Discover + load prior state
    if (!opts.json) info(t('discover.running'));
    const config = await loadConfig(ROOT);
    const components = await discover(ROOT, config);
    const prevState = await loadState(ROOT, config.stateFile);
    const osInfo = await detectOs();

    if (!components.length) {
      if (opts.json)
        stdout.write(JSON.stringify({ lang, os: osInfo.label, components: [] }, null, 2) + '\n');
      else warn(t('discover.none'));
      return 0;
    }

    const counts = components.reduce((acc, x) => ((acc[x.type] = (acc[x.type] || 0) + 1), acc), {});
    if (!opts.json) {
      ok(
        t('discover.summary', {
          total: components.length,
          skill: counts.skill || 0,
          agent: counts.agent || 0,
          subAgent: counts['sub-agent'] || 0,
        }),
      );
    }

    // 2. Compare against prior state (idempotency)
    const diffs = diffComponents(components, prevState);
    const activeComponents = diffs.filter((d) => d.isActive).map((d) => d.component);

    if (!opts.json) {
      stdout.write(`\n${c.bold}${t('state.header')}${c.reset}\n`);
      printTable(
        [t('col.name'), t('col.type'), t('col.status')],
        diffs.map((d) => {
          const stateLabel = d.isActive
            ? t('state.active')
            : d.isChanged
              ? t('state.changed')
              : t('state.new');
          return [truncate(d.component.id, 32), d.component.type, stateLabel];
        }),
      );
    }

    // 3. Selective restart (RF-05) — explicit --restart or interactive prompt when something is active
    let restartSelection = [];
    if (opts.restartIds) {
      const wanted = new Set(opts.restartIds);
      restartSelection = activeComponents.filter((comp) => wanted.has(comp.id));
    } else if ((opts.restart || interactive) && activeComponents.length && rl) {
      stdout.write(`\n`);
      restartSelection = await restartMenu(rl, activeComponents, t);
      if (restartSelection.length) info(t('restart.selected', { count: restartSelection.length }));
      else if (opts.restart) info(t('restart.cancelled'));
    } else if (opts.restart && !activeComponents.length && !opts.json) {
      info(t('restart.none'));
    }
    const restartKeys = new Set(restartSelection.map((comp) => componentKey(comp)));

    // 4. Start (validate) pending + selected components (RF-03); skip already-active unless forced
    if (!opts.json) stdout.write(`\n${c.bold}${t('start.header')}${c.reset}\n`);
    const results = [];
    const nextComponentsState = {};
    for (const d of diffs) {
      const key = componentKey(d.component);
      const willValidate = opts.force || !d.isActive || restartKeys.has(key);

      let status;
      let validation = { status: 'ok' };
      if (willValidate) {
        validation = validateComponent(d.component, components);
        status = validation.status; // 'ok' | 'error'
      } else {
        status = 'skipped';
      }

      nextComponentsState[key] = {
        status: status === 'skipped' ? prevState.components[key]?.status || 'ok' : status,
        hash: d.hash,
      };

      const reason = translateReason(t, validation);
      results.push({ component: d.component, status, reason });

      if (!opts.json) {
        const meta = STATUS[status];
        const line = `${meta.symbol} ${truncate(d.component.id, 36)} [${d.component.type}] — ${truncate(d.component.description, 52)}`;
        if (status === 'ok') ok(line);
        else if (status === 'error') {
          uiError(line);
          if (reason) stdout.write(`   ${c.dim}↳ ${reason}${c.reset}\n`);
        } else info(line);
      }
    }

    // 5. Persist state
    const nowIso = new Date().toISOString();
    await saveState(ROOT, config.stateFile, {
      lastRun: nowIso,
      os: osInfo.label,
      components: nextComponentsState,
    });

    // 6. Summary
    const okCount = results.filter((r) => r.status === 'ok').length;
    const errCount = results.filter((r) => r.status === 'error').length;
    const skipCount = results.filter((r) => r.status === 'skipped').length;

    if (opts.json) {
      stdout.write(
        JSON.stringify(
          {
            lang,
            os: osInfo.label,
            lastRun: nowIso,
            counts: { total: results.length, ok: okCount, error: errCount, skipped: skipCount },
            components: results.map((r) => ({
              id: r.component.id,
              type: r.component.type,
              status: r.status,
              description: r.component.description,
              reason: r.reason || undefined,
            })),
          },
          null,
          2,
        ) + '\n',
      );
      return 0; // validation errors are reported, never fatal (CA-06)
    }

    stdout.write(`\n${c.bold}${t('summary.header')}${c.reset}\n`);
    printTable(
      [t('col.name'), t('col.type'), t('col.status'), t('col.description')],
      results.map((r) => [
        truncate(r.component.id, 32),
        r.component.type,
        `${STATUS[r.status].symbol} ${t(STATUS[r.status].key)}`,
        truncate(r.component.description, 44),
      ]),
    );
    stdout.write(
      `\n${t('summary.counts', { total: results.length, ok: okCount, error: errCount, skipped: skipCount })}\n`,
    );

    // 7. Export report (RF-06)
    const reportComponents = results.map((r) => ({
      id: r.component.id,
      type: r.component.type,
      statusSymbol: STATUS[r.status].symbol,
      statusLabel: t(STATUS[r.status].key),
      description: r.component.description,
    }));
    const issues = results
      .filter((r) => r.status === 'error')
      .map((r) => ({ id: r.component.id, type: r.component.type, reason: r.reason }));

    let doExport = opts.export;
    if (!opts.export && interactive && rl) {
      const answer = (await ask(rl, t('export.prompt'), 'N')).trim().toLowerCase();
      doExport = answer === 'y' || answer === 'yes' || answer === 's' || answer === 'si';
    }

    if (doExport) {
      const fallbackDir = config.reportDir || '.';
      let targetDir;
      if (opts.exportDir) {
        targetDir = opts.exportDir; // --export=<dir>
      } else if (interactive && rl) {
        targetDir = (await ask(rl, t('export.pathPrompt'), fallbackDir)) || fallbackDir; // Enter → project root
      } else {
        targetDir = fallbackDir; // non-interactive bare --export
      }
      try {
        const timestamp = nowIso.replace(/:/g, '-').replace(/\..+$/, '');
        const content = renderReport({
          t,
          dateTime: nowIso,
          osLabel: osInfo.label,
          components: reportComponents,
          issues,
        });
        const filePath = await writeReport(ROOT, targetDir, timestamp, content);
        ok(t('export.done', { path: filePath }));
      } catch (err) {
        uiError(t('export.failed', { error: err.message }));
      }
    } else if (!opts.json) {
      info(t('export.skipped'));
    }

    return 0;
  } finally {
    if (rl) rl.close();
  }
}

main()
  .then((code) => exit(code ?? 0))
  .catch((err) => {
    uiError(err?.stack || String(err));
    exit(1);
  });
