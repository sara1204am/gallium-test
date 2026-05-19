// Forge 4-stage pipeline — shared types.
//
// Stages:
//   1. extract  — brief (text) → ForgeExtraction (LLM + Zod retry ≤3)
//   2. generate — ForgeExtraction → file map (_schema.ts, seed.ts, messages.*.json, migration.sql)
//   3. apply    — write files to a workspace dir + `prisma validate` + `pnpm typecheck`
//   4. pr       — open Draft PR via `gh` CLI (or print manifest if `gh` is absent)
//
// ADR-025: every PR is Draft. The
// pipeline never sets `auto-merge`, never approves the PR, and includes an
// AI-confidence score + human-review checklist in the body.
import { z } from 'zod';

// ─── Extraction — the LLM's structured output ────────────────────────────────

export const forgeFieldSchema = z.object({
  name: z.string().min(1).max(60).regex(/^[a-z][a-zA-Z0-9_]*$/),
  type: z.enum([
    'text',
    'longText',
    'number',
    'integer',
    'date',
    'datetime',
    'boolean',
    'email',
    'phone',
    'enum',
    'relation',
  ]),
  required: z.boolean().default(false),
  enumValues: z.array(z.string().max(60)).max(40).optional(),
  /** When `type=relation`, the target entityName (must be a known model). */
  relationTarget: z.string().max(60).optional(),
  /** ICU pattern for number/date; HTML5 input attribute for text. */
  format: z.string().max(120).optional(),
  /** Multi-language label seed; missing locales fill with [TODO]. */
  labels: z.record(z.string().min(1).max(120)).optional(),
}).strict();
export type ForgeField = z.infer<typeof forgeFieldSchema>;

export const forgeExtractionSchema = z.object({
  /** Short kebab-case name used in branch + file paths. */
  slug: z.string().min(2).max(60).regex(/^[a-z][a-z0-9-]*$/),
  /** Human title. */
  title: z.string().min(1).max(120),
  /** snake_case Prisma model name. New if it doesn't exist, additive otherwise. */
  entityName: z.string().min(1).max(60).regex(/^[a-z][a-z0-9_]*$/),
  description: z.string().max(2000).optional(),
  fields: z.array(forgeFieldSchema).min(1).max(40),
  /** LLM-self-reported 0..1 — used by ADR-025 confidence badge in the PR body. */
  confidence: z.number().min(0).max(1).default(0.5),
  notes: z.array(z.string().max(400)).max(10).optional(),
}).strict();
export type ForgeExtraction = z.infer<typeof forgeExtractionSchema>;

// ─── Generated file map — produced by stage 2 ────────────────────────────────

export interface GeneratedFile {
  /** Path relative to the repo root, e.g. `apps/web/_schema/<slug>.ts`. */
  path: string;
  /** UTF-8 contents. */
  content: string;
  /** Hint for the apply stage — `migration` files get `prisma migrate dev`. */
  kind: 'schema' | 'seed' | 'messages' | 'migration' | 'service' | 'other';
}

export interface ForgeGenerationOutput {
  files: GeneratedFile[];
  /** Suggested branch name (without `forge/` prefix). */
  branch: string;
  /** Body for the Draft PR. */
  prBody: string;
}

// ─── Stage events — streamed by the orchestrator ─────────────────────────────

export type ForgeStageName = 'extract' | 'generate' | 'apply' | 'pr';
export type ForgeStageStatus = 'started' | 'progress' | 'ok' | 'failed';

export interface ForgeStageEvent {
  stage: ForgeStageName;
  status: ForgeStageStatus;
  ts: number;
  /** Free-form message — surfaced in the SSE timeline + ai_prompt_log audit. */
  message?: string;
  /** Stage-specific structured payload (e.g. PR URL on `pr#ok`). */
  data?: unknown;
}

// ─── Pipeline-level inputs/outputs ───────────────────────────────────────────

export interface ForgeRunInput {
  /** Raw brief text — usually pulled from a PDF / .md / .txt file by the CLI. */
  briefText: string;
  /** Stable id used for branch naming + audit log. */
  runId: string;
  /** Best-effort caller identifier (admin user id from JWT). */
  authorId: string;
}

export interface ForgeRunOutcome {
  runId: string;
  extraction: ForgeExtraction | null;
  files: GeneratedFile[];
  applied: { typecheckPassed: boolean; prismaValidatePassed: boolean } | null;
  pr: { url: string | null; branch: string | null; mode: 'gh' | 'manifest' } | null;
  errors: string[];
}
