import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { getDefaultDevName } from './os.mjs';
import { c, ask } from './ui.mjs';

const PROFILE_OPTIONS = [
  { key: 'clamav', num: '1', desc: 'Escaneo real de virus (~300 MB la primera vez)' },
  { key: 'langfuse', num: '2', desc: 'Observabilidad LLM (crea DB \'langfuse\' en Postgres)' },
  { key: 'tempo', num: '3', desc: 'Tracing distribuido + Grafana' },
  { key: 'nginx', num: '4', desc: 'Proxy reverso local en :8080/:8443' },
];

const SEED_OPTIONS = [
  { key: 'users-roles', label: '1', desc: '5 usuarios rápidos (recomendado para dev)' },
  { key: 'full', label: '2', desc: 'Seed completo con catálogos y beneficiarios demo' },
  { key: 'skip', label: '3', desc: 'Sin seed' },
];

function parseProfiles(input) {
  const selected = new Set();
  const parts = input.split(',').map(s => s.trim()).filter(Boolean);
  for (const p of parts) {
    const match = PROFILE_OPTIONS.find(o => o.num === p || o.key === p);
    if (match) selected.add(match.key);
  }
  return {
    clamav: selected.has('clamav'),
    langfuse: selected.has('langfuse'),
    tempo: selected.has('tempo'),
    nginx: selected.has('nginx'),
  };
}

function parseSeed(input) {
  const trimmed = input.trim();
  if (trimmed === '2') return 'full';
  if (trimmed === '3') return 'skip';
  return 'users-roles';
}

async function promptUser({ root, argv, osInfo }) {
  const rl = createInterface({ input: stdin, output: stdout });
  const envPath = resolve(root, '.env');
  const envExists = existsSync(envPath);

  let answers = {
    devName: getDefaultDevName(),
    aiKey: '',
    aiModel: 'gpt-4o-mini',
    aiBaseUrl: '',
    aiEmbeddingModel: 'text-embedding-3-small',
    profiles: { clamav: false, langfuse: false, tempo: false, nginx: false },
    seedChoice: 'users-roles',
    regenerateEnv: false,
    installDeps: true,
  };

  try {
    stdout.write('\n');
    stdout.write(`${c.bold}Gallium Bootstrap — Configuración del entorno${c.reset}\n`);
    stdout.write(`${c.dim}Responde o presiona ENTER para usar el valor por defecto.${c.reset}\n\n`);

    const devName = await ask(rl, `${c.cyan}Tu nombre${c.reset} (para logs y comentarios en .env)`, answers.devName);
    answers.devName = devName || answers.devName;

    const aiKey = await ask(rl, `${c.cyan}OpenAI / Anthropic / OpenRouter API key${c.reset} (ENTER para omitir)`);
    answers.aiKey = aiKey;

    if (answers.aiKey) {
      stdout.write(`${c.dim}  API key configurada.${c.reset}\n`);
    } else {
      stdout.write(`${c.yellow}  Sin AI_KEY: las funciones de IA no estarán disponibles hasta que la configures. Puedes editar .env después.${c.reset}\n`);
    }

    const aiModel = await ask(rl, `${c.cyan}Modelo principal${c.reset}`, answers.aiModel);
    answers.aiModel = aiModel || answers.aiModel;

    const aiBaseUrl = await ask(rl, `${c.cyan}Base URL OpenAI-compatible${c.reset} (ENTER para usar OpenAI por defecto)`);
    answers.aiBaseUrl = aiBaseUrl || '';

    const aiEmbedding = await ask(rl, `${c.cyan}Modelo de embeddings${c.reset}`, answers.aiEmbeddingModel);
    answers.aiEmbeddingModel = aiEmbedding || answers.aiEmbeddingModel;

    stdout.write(`\n${c.cyan}Perfiles opcionales${c.reset} (separados por coma, ENTER para ninguno):\n`);
    for (const o of PROFILE_OPTIONS) {
      stdout.write(`  ${c.bold}${o.num})${c.reset} ${o.key.padEnd(12)} — ${o.desc}\n`);
    }
    stdout.write(`${c.dim}Ej: 1,3 para clamav + tempo${c.reset}\n`);
    const profilesInput = await ask(rl, `${c.cyan}Perfiles${c.reset}`);
    if (profilesInput.trim()) {
      answers.profiles = parseProfiles(profilesInput);
    }

    stdout.write(`\n${c.cyan}Datos iniciales${c.reset}:\n`);
    for (const o of SEED_OPTIONS) {
      const mark = o.key === answers.seedChoice ? ' ← default' : '';
      stdout.write(`  ${c.bold}${o.label})${c.reset} ${o.desc}${c.dim}${mark}${c.reset}\n`);
    }
    const seedInput = await ask(rl, `${c.cyan}Seed${c.reset}`, '1');
    answers.seedChoice = parseSeed(seedInput);

    if (envExists) {
      stdout.write(`\n${c.yellow}Ya existe un archivo .env.${c.reset}\n`);
      const regen = await ask(rl, `${c.cyan}¿Sobrescribir .env existente?${c.reset} (y/N)`, 'N');
      answers.regenerateEnv = regen.toLowerCase() === 'y';
    }

    const installInput = await ask(rl, `${c.cyan}¿Instalar dependencias con pnpm?${c.reset} (Y/n)`, 'Y');
    answers.installDeps = installInput.toLowerCase() !== 'n';

  } finally {
    rl.close();
  }

  return answers;
}

function answersFromEnv() {
  const devName = process.env.DEV_NAME || getDefaultDevName();
  const aiKey = process.env.AI_KEY || '';
  const aiModel = process.env.AI_MODEL || 'gpt-4o-mini';
  const aiBaseUrl = process.env.AI_BASE_URL || '';
  const aiEmbeddingModel = process.env.AI_EMBEDDING_MODEL || 'text-embedding-3-small';

  const profilesRaw = process.env.BOOTSTRAP_PROFILES || '';
  const profiles = { clamav: false, langfuse: false, tempo: false, nginx: false };
  if (profilesRaw) {
    const parsed = parseProfiles(profilesRaw);
    Object.assign(profiles, parsed);
  }

  const seedChoice = process.env.BOOTSTRAP_SEED === 'full' ? 'full' :
                     process.env.BOOTSTRAP_SEED === 'skip' ? 'skip' : 'users-roles';

  return {
    devName, aiKey, aiModel, aiBaseUrl, aiEmbeddingModel,
    profiles, seedChoice,
    regenerateEnv: false,
    installDeps: true,
  };
}

export { promptUser, answersFromEnv };
