import { stdout } from 'node:process';

const HELP_TEXT = `Gallium Bootstrap — configura el entorno de desarrollo

Uso:
  node scripts/bootstrap.mjs [opciones]
  pnpm setup [opciones]

Opciones:
  --check              Solo valida requisitos, no modifica nada
  --yes                Acepta todos los defaults; no hace prompts
  --json               Output en formato JSON (para CI)
  --skip-install       No corre pnpm install
  --skip-docker        Asume Docker stack ya levantada
  --skip-db            No corre migraciones ni seed
  --reset-env          Sobrescribe .env aunque exista
  --profile <name>     Perfiles: clamav, langfuse, tempo, nginx (repetible)
  --seed <choice>      users-roles | full | skip
  -h, --help           Muestra esta ayuda

Variables de entorno (modo no-TTY):
  DEV_NAME, AI_KEY, AI_MODEL, AI_BASE_URL, AI_EMBEDDING_MODEL,
  BOOTSTRAP_PROFILES (CSV), BOOTSTRAP_SEED

Ejemplos:
  pnpm setup                              # Modo interactivo normal
  pnpm setup --yes                        # Acepta todos los defaults
  pnpm setup --check                      # Solo pre-flight
  pnpm setup --profile langfuse --profile tempo
  pnpm setup --skip-install --skip-docker # Solo DB + seed

Después de un setup exitoso, ejecuta:
  pnpm dev

Más info: AGENTS.md (raíz) → sección Commands
`;

function printHelp() {
  stdout.write(HELP_TEXT);
}

export { HELP_TEXT, printHelp };
