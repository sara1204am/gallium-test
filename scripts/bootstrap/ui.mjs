import { stdout, stderr } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

const isTTY = stdout.isTTY && !process.env.NO_COLOR;

const c = isTTY ? {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
} : {
  reset: '', bold: '', dim: '',
  red: '', green: '', yellow: '', blue: '', cyan: '', magenta: '', gray: '',
};

function log(msg) {
  stdout.write(String(msg) + '\n');
}

function info(msg) {
  stdout.write(`${c.cyan}ℹ${c.reset} ${msg}\n`);
}

function ok(msg) {
  stdout.write(`${c.green}✓${c.reset} ${msg}\n`);
}

function warn(msg) {
  stderr.write(`${c.yellow}⚠${c.reset} ${msg}\n`);
}

function error(msg) {
  stderr.write(`${c.red}✗${c.reset} ${msg}\n`);
}

function step(n, total, msg) {
  const prefix = c.dim + `[${String(n).padStart(String(total).length, '0')}/${total}]` + c.reset;
  stdout.write(`${prefix} ${c.blue + msg + c.reset}\n`);
}

function banner(text) {
  const line = '─'.repeat(62);
  stdout.write(`${c.gray}╔${line}╗${c.reset}\n`);
  const padding = Math.max(0, Math.floor((62 - text.length) / 2));
  const left = padding;
  const right = 62 - text.length - left;
  stdout.write(`${c.gray}║${' '.repeat(left)}${c.bold}${text}${' '.repeat(right)}${c.reset}${c.gray}║${c.reset}\n`);
  stdout.write(`${c.gray}╚${line}╝${c.reset}\n`);
}

function table(rows) {
  if (!rows || rows.length === 0) return;
  const maxKey = rows.reduce((m, [k]) => Math.max(m, k.length), 0);
  for (const [key, value] of rows) {
    stdout.write(`  ${c.cyan + key.padEnd(maxKey) + c.reset}  ${value}\n`);
  }
}

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function spinner(text) {
  let frame = 0;
  let interval = null;

  function draw() {
    if (!isTTY) return;
    const f = SPINNER_FRAMES[frame % SPINNER_FRAMES.length];
    stdout.write(`\r${c.dim}${f} ${text}${' '.repeat(20)}${c.reset}`);
    frame++;
  }

  function stop(okFlag, finalText) {
    if (interval) clearInterval(interval);
    if (!isTTY) return;
    stdout.write('\r\x1b[K');
    const msg = finalText || text;
    if (okFlag) {
      stdout.write(`${c.green}✓${c.reset} ${msg}\n`);
    } else {
      stdout.write(`${c.red}✗${c.reset} ${msg}\n`);
    }
  }

  function update(newText) {
    text = newText;
    draw();
  }

  if (isTTY) {
    interval = setInterval(draw, 80);
    draw();
  }

  return { stop, update };
}

function progressBar(current, total, width = 30) {
  const filled = Math.round((current / total) * width);
  const empty = width - filled;
  const bar = c.green + '█'.repeat(filled) + c.dim + '░'.repeat(empty) + c.reset;
  return `[${bar}] ${current}/${total}`;
}

function ask(rl, question, defaultValue) {
  const suffix = defaultValue !== undefined ? ` [${defaultValue}]: ` : ': ';
  return rl.question(question + suffix).then(a => {
    const trimmed = a.trim();
    return trimmed === '' && defaultValue !== undefined ? defaultValue : trimmed;
  });
}

export {
  c, log, info, ok, warn, error,
  step, banner, table, spinner, progressBar, ask,
  isTTY,
};
