// Forge orchestrator — drives the 4-stage pipeline and emits stage events
// to a caller-provided emitter. The SSE route adapts the emitter into a
// text/event-stream; the CLI adapts it into stdout lines. Both reuse the
// same event sequence — defined once here.
import type {
  ForgeRunInput,
  ForgeRunOutcome,
  ForgeStageEvent,
} from './types';
import type { RequestContext } from '../../http/context';
import { extract } from './extract';
import { generate } from './generate';
import { apply } from './apply';
import { openPr } from './pr';

export type StageEmitter = (event: ForgeStageEvent) => void;

export interface RunOpts {
  emitter?: StageEmitter;
  /** Skip stage 4 entirely (CLI dry-run). */
  skipPr?: boolean;
  /** Force stage 4 mode (tests). */
  prMode?: 'gh' | 'manifest';
}

export async function runForge(
  ctx: RequestContext,
  input: ForgeRunInput,
  opts: RunOpts = {},
): Promise<ForgeRunOutcome> {
  const emit = opts.emitter ?? (() => {});
  const errors: string[] = [];
  const outcome: ForgeRunOutcome = {
    runId: input.runId,
    extraction: null,
    files: [],
    applied: null,
    pr: null,
    errors,
  };

  // ── Stage 1 — extract ────────────────────────────────────────────────────
  emit({ stage: 'extract', status: 'started', ts: Date.now() });
  try {
    const result = await extract(ctx, input.briefText);
    outcome.extraction = result.extraction;
    emit({
      stage: 'extract',
      status: 'ok',
      ts: Date.now(),
      message: `Extracted "${result.extraction.title}" (${result.extraction.fields.length} fields, ${result.attempts} LLM attempt(s))`,
      data: { attempts: result.attempts, confidence: result.extraction.confidence },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'extract_failed';
    errors.push(`extract: ${message}`);
    emit({ stage: 'extract', status: 'failed', ts: Date.now(), message });
    return outcome;
  }

  // ── Stage 2 — generate ───────────────────────────────────────────────────
  emit({ stage: 'generate', status: 'started', ts: Date.now() });
  let gen: ReturnType<typeof generate>;
  try {
    gen = generate(outcome.extraction!);
    outcome.files = gen.files;
    emit({
      stage: 'generate',
      status: 'ok',
      ts: Date.now(),
      message: `Generated ${gen.files.length} file(s)`,
      data: { paths: gen.files.map((f) => f.path) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'generate_failed';
    errors.push(`generate: ${message}`);
    emit({ stage: 'generate', status: 'failed', ts: Date.now(), message });
    return outcome;
  }

  // ── Stage 3 — apply ──────────────────────────────────────────────────────
  emit({ stage: 'apply', status: 'started', ts: Date.now() });
  try {
    const applied = await apply(gen.files);
    outcome.applied = applied.skipped
      ? null
      : { typecheckPassed: applied.typecheckPassed, prismaValidatePassed: applied.prismaValidatePassed };
    emit({
      stage: 'apply',
      status: 'ok',
      ts: Date.now(),
      message: applied.skipped
        ? 'apply skipped (set FORGE_APPLY=true to enable writes + validate)'
        : `apply: typecheck=${applied.typecheckPassed ? 'pass' : 'fail'}, prisma validate=${applied.prismaValidatePassed ? 'pass' : 'fail'}`,
      data: applied,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'apply_failed';
    errors.push(`apply: ${message}`);
    emit({ stage: 'apply', status: 'failed', ts: Date.now(), message });
    // Carry on to stage 4 — per FORGE_SLA.md a CI failure still opens a
    // Draft PR with the annotation so a human can see what went wrong.
  }

  // ── Stage 4 — pr ─────────────────────────────────────────────────────────
  if (opts.skipPr) {
    emit({ stage: 'pr', status: 'ok', ts: Date.now(), message: 'PR step skipped (dry run)' });
    return outcome;
  }
  emit({ stage: 'pr', status: 'started', ts: Date.now() });
  try {
    // Regenerate the PR body now that the apply outcome is known — gives
    // the reviewer the validation summary embedded in the PR text.
    const finalGen = generate(outcome.extraction!, { applied: outcome.applied });
    const pr = await openPr(finalGen, { runId: input.runId, forceMode: opts.prMode });
    outcome.pr = { url: pr.url, branch: pr.branch, mode: pr.mode };
    emit({
      stage: 'pr',
      status: 'ok',
      ts: Date.now(),
      message: pr.mode === 'gh' && pr.url ? `Draft PR opened: ${pr.url}` : `Manifest written: ${pr.branch}`,
      data: { url: pr.url, branch: pr.branch, mode: pr.mode },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'pr_failed';
    errors.push(`pr: ${message}`);
    emit({ stage: 'pr', status: 'failed', ts: Date.now(), message });
  }

  return outcome;
}
