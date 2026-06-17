#!/usr/bin/env bash
# =============================================================================
# verify.sh — Final end-to-end verification gate for the Form Engine Rework.
# Proves every acceptance criterion in REQUIREMENTS.md that can be automated,
# then prints the manual checklist for the remainder.
#
# Run from the REPO ROOT:   bash docs/form-engine-rework/verify.sh
# Exit 0 = every automated criterion passed. Non-zero = at least one failed.
#
# Zero-cost contract: this MUST pass with AI_MODE=mock, TURNSTILE_MODE=off, and
# only local docker infra. No paid service or external account is required.
# =============================================================================
set -uo pipefail

# Resolve repo root from this script's location.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT"

PASS=0; FAIL=0
declare -a FAILED_STEPS=()

step() {  # step "<R-tags>" "<label>" <command...>
  local tags="$1"; local label="$2"; shift 2
  echo ""
  echo "──────────────────────────────────────────────────────────────────────"
  echo "▶ [$tags] $label"
  echo "  \$ $*"
  if "$@"; then
    echo "  ✓ PASS [$tags] $label"
    PASS=$((PASS+1))
  else
    echo "  ✗ FAIL [$tags] $label"
    FAIL=$((FAIL+1)); FAILED_STEPS+=("[$tags] $label")
  fi
}

# A grep-based assertion: succeeds when the pattern is ABSENT (anti-pattern check).
absent() {  # absent "<R-tags>" "<label>" "<regex>" <path...>
  local tags="$1"; local label="$2"; local re="$3"; shift 3
  echo ""
  echo "──────────────────────────────────────────────────────────────────────"
  echo "▶ [$tags] $label  (asserting ABSENT: /$re/)"
  # Source only — test files legitimately reference anti-patterns to assert they
  # are rejected (e.g. a DSL test for `eval(` being refused), and comments may
  # name a removed symbol. Exclude tests from anti-pattern scans.
  local GREP_EXCL="--exclude=*.test.* --exclude=*.spec.*"
  if grep -REn $GREP_EXCL "$re" "$@" >/dev/null 2>&1; then
    echo "  ✗ FAIL [$tags] $label — pattern found:"
    grep -REn $GREP_EXCL "$re" "$@" 2>/dev/null | head -10 | sed 's/^/      /'
    FAIL=$((FAIL+1)); FAILED_STEPS+=("[$tags] $label")
  else
    echo "  ✓ PASS [$tags] $label"
    PASS=$((PASS+1))
  fi
}

echo "=========================================================================="
echo " Form Engine Rework — Final Verification"
echo " AI_MODE=${AI_MODE:-<unset>}  TURNSTILE_MODE=${TURNSTILE_MODE:-<unset>}  NODE_ENV=${NODE_ENV:-<unset>}"
echo "=========================================================================="

# --- Zero-cost env guard (R15) -------------------------------------------------
if [[ "${AI_MODE:-mock}" != "mock" ]]; then
  echo "WARNING: AI_MODE is not 'mock' — this gate is meant to prove the zero-cost path." >&2
fi

# --- Repo-wide invariants (I1–I4) ---------------------------------------------
step  "I1"        "Typecheck all packages"                 pnpm -r typecheck
# I2 per REQUIREMENTS is "biome passes on all TOUCHED files" — lint the files this
# rework created/modified, not the whole dirs (which carry pre-existing debt in
# untouched files — CatalogPicker/ExpressionBuilder test fixtures etc. — that is
# the deferred Phase 4 cleanup, tracked in DECISIONS D-27).
step  "I2"        "Lint rework-touched form files (biome)"  pnpm --filter @ga10/web exec biome check \
  src/components/forms/Ga10Form.tsx src/components/forms/Ga10Form.test.tsx \
  src/components/forms/Ga10FormsRenderer.tsx src/components/forms/FormNodeRenderer.tsx \
  src/components/forms/FormNodeRenderer.test.tsx src/components/forms/preview-adapter.ts \
  src/components/forms/FieldRow.tsx src/components/forms/types.ts
# Scope the 'any' check to the NEW form contract (this rework's surface), not all
# of types/schemas — pre-existing unrelated `any` in e.g. report-canvas is debt
# tracked elsewhere, not part of this contract.
absent "I1"       "No untagged 'any' in the form contract" ':\s*any\b' packages/shared/src/forms packages/shared/src/types/forms.ts packages/shared/src/schemas/form-field.ts

# --- Contract / convergence (R2,R3,R4,R5) -------------------------------------
step  "R2,R3,R5"  "@ga10/shared tests (contract, lowerSchema, showOn evaluator)"  pnpm --filter @ga10/shared test
absent "R3"       "Old client-only leafToFormField removed"  'leafToFormField' apps/web/src/components
absent "R5"       "No eval/Function on expressions"          '\beval\(|new Function\(' packages/shared/src apps/web/src/components/forms

# --- Runtime + authoring component tests (R1,R6,R7,R8,R9,R10,R11) -------------
step  "R6,R7,R8,R9,R10,R11" "Web component tests (forms + form-engine)" \
      pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine

# --- Server / security / lifecycle (R4,R12,R13,R14) ---------------------------
# Scoped to the form-engine server surface — R4/R12/R14 are all about the
# form-engine resolver/security/lifecycle. (The repo's wider src/server has
# pre-existing failures in unrelated modules — ai/tool-registry, data-import —
# that import nothing from this rework; they are tracked separately.)
step  "R4,R12,R14" "Server tests (resolver, security, lifecycle)"  pnpm --filter @ga10/web test -- src/server/services/form-engine src/server/repositories/form-engine

# --- SQLi / raw-key static check (R12) ----------------------------------------
# Postgres FORBIDS bind parameters in CREATE MATERIALIZED VIEW, so $executeRawUnsafe
# is unavoidable for the pivot DDL. The correct defense is a strict allowlist on
# every inlined identifier BEFORE the SQL is built — so we verify the guard is
# present, not that executeRawUnsafe is absent (which is impossible here).
echo ""
echo "──────────────────────────────────────────────────────────────────────"
echo "▶ [R12] pivot-view field-key allowlist guard present"
if grep -Eq 'FIELD_KEY_REGEX|assertSafeFieldKey' apps/web/src/server/services/form-engine/pivot-view.service.ts; then
  echo "  ✓ PASS [R12] pivot-view field-key allowlist guard present"; PASS=$((PASS+1))
else
  echo "  ✗ FAIL [R12] pivot-view field-key allowlist guard MISSING"; FAIL=$((FAIL+1)); FAILED_STEPS+=("[R12] pivot allowlist")
fi
if command -v semgrep >/dev/null 2>&1; then
  step "R12"      "Semgrep clean on server code"            semgrep --error --config semgrep.yml apps/web/src/server
else
  echo ""; echo "  ⚠ semgrep not installed — MANUAL: run 'semgrep --config semgrep.yml apps/web/src/server'"
fi

# --- Dead code (R13) ----------------------------------------------------------
if pnpm exec knip --version >/dev/null 2>&1; then
  step "R13"      "Dead-code gate (knip)"                   pnpm knip
else
  echo ""; echo "  ⚠ knip not installed — MANUAL (R13): run 'pnpm knip' where available"
fi

# --- E2E: convergence (R1) ----------------------------------------------------
# The spec `apps/web/e2e/form-engine-convergence.spec.ts` exists (API-level,
# seed-tolerant). Running it needs the full app+docker stack, so it is OPT-IN via
# RUN_E2E=1 — otherwise MANUAL (this keeps the gate runnable in any environment).
# The convergence MECHANISM is also proven without a stack by the runnable tests:
#   packages/shared/src/forms/convergence.test.ts          (author→lower→validate)
#   apps/web/src/components/forms/Ga10Form.formId.test.tsx (resolve→render by id)
#   apps/web/src/components/forms/FormNodeRenderer.test.tsx (containers/wizard/array)
if [[ "${RUN_E2E:-0}" == "1" ]]; then
  step "R1,R9,R10" "E2E convergence (live stack)"  pnpm --filter @ga10/web test:e2e -- form-engine-convergence
else
  echo ""; echo "  ⚠ E2E opt-in — MANUAL (R1): start the stack and run"
  echo "     RUN_E2E=1 pnpm --filter @ga10/web test:e2e -- form-engine-convergence"
fi

# --- Summary ------------------------------------------------------------------
echo ""
echo "=========================================================================="
echo " AUTOMATED RESULT:  PASS=$PASS  FAIL=$FAIL"
if (( FAIL > 0 )); then
  printf '   - %s\n' "${FAILED_STEPS[@]}"
fi
echo "=========================================================================="
cat <<'MANUAL'

 MANUAL CHECKLIST (confirm by inspection — items not fully automatable):
  [ ] R6  <Ga10Form> rejects passing both formId AND schema (dev-time error) and neither.
  [ ] R7  appearance tokens visibly apply (accent/surface/radius/font) on .ga10-form-scope.
  [ ] R11 If DnD/bulk authoring was deferred per DECISIONS fallback, the deferral is logged
          and the minimal add/remove/indent authoring path works.
  [ ] R12e Turnstile fails CLOSED when NODE_ENV=production (set NODE_ENV=production locally,
          confirm submit is blocked without a token).
  [ ] R15 Switching AI_MODE=mock→live and TURNSTILE_MODE=off→test is CONFIG-ONLY
          (env.formengine.example) — no code change needed.
  [ ] semgrep run confirmed clean if it was not installed during this run.

 Record the final criteria map (R1..R15) in PROGRESS.md Phase 6.
MANUAL

if (( FAIL > 0 )); then
  echo ""; echo "GATE: ✗ FAILED — fix the failing steps above before claiming done."
  exit 1
fi
echo ""; echo "GATE: ✓ all automated criteria PASSED. Complete the manual checklist to finish Phase 6."
exit 0
