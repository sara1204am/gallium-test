'use client';

// Runtime hook for Form Builder v3a behavior blocks.
// Evaluates dependency/calc blocks reactively against the current form values
// and returns the per-field hidden/disabled/required state. Validation blocks
// are not handled here — they piggy-back on RHF's submit cycle via a custom
// validator in the renderer.

import { useEffect, useMemo, useRef } from 'react';
import { useWatch, type Control, type UseFormSetValue } from 'react-hook-form';
import type { FieldBlocks, FormField } from '@ga10/shared';
import { evaluate, parse, toBool } from '@ga10/shared';
import type { AstNode } from '@ga10/shared';
import type { FormValues } from './types';

export interface BlockState {
  hidden: Set<string>;
  disabled: Set<string>;
  dynamicRequired: Set<string>;
}

interface Options {
  fields: FormField[];
  configs: Record<string, FieldBlocks>;
  control: Control<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  /** When false, all blocks are ignored — FORMS_DYNAMIC_DISABLED kill-switch. */
  enabled: boolean;
}

interface CompiledBlock {
  fieldName: string;
  calc?: { ast: AstNode; watches: string[]; readOnly: boolean };
  showWhen?: AstNode;
  disableWhen?: AstNode;
  requireWhen?: AstNode;
}

function compile(fields: FormField[], configs: Record<string, FieldBlocks>): CompiledBlock[] {
  const out: CompiledBlock[] = [];
  for (const f of fields) {
    const c = configs[f.name];
    if (!c) continue;
    const entry: CompiledBlock = { fieldName: f.name };
    try {
      if (c.calc) entry.calc = { ast: parse(c.calc.expr), watches: c.calc.watches, readOnly: c.calc.readOnly };
      if (c.dependencyRule?.showWhen) entry.showWhen = parse(c.dependencyRule.showWhen);
      if (c.dependencyRule?.disableWhen) entry.disableWhen = parse(c.dependencyRule.disableWhen);
      if (c.dependencyRule?.requireWhen) entry.requireWhen = parse(c.dependencyRule.requireWhen);
      out.push(entry);
    } catch {
      // Skip malformed blocks at runtime — authoring should have caught these,
      // but we never want a bad save to crash the form.
    }
  }
  return out;
}

export function useFormBlocks({ fields, configs, control, setValue, enabled }: Options): BlockState {
  const compiled = useMemo(() => (enabled ? compile(fields, configs) : []), [fields, configs, enabled]);

  // Watch only the union of fields that any block reads. RHF's useWatch returns
  // every value when `name` is omitted; passing `name: undefined` is fine for
  // simple forms but can be expensive on large ones. We accept the cost here —
  // the alternative is much more bookkeeping.
  const values = useWatch({ control }) as Record<string, unknown>;

  // Track the last-computed calc value per field so we only call setValue when
  // the result actually changed. Prevents the render → setValue → render loop.
  const lastCalc = useRef<Record<string, unknown>>({});

  useEffect(() => {
    if (!enabled) return;
    for (const block of compiled) {
      if (!block.calc) continue;
      try {
        const next = evaluate(block.calc.ast, values);
        if (lastCalc.current[block.fieldName] === next) continue;
        lastCalc.current[block.fieldName] = next;
        if (next !== values[block.fieldName]) {
          setValue(
            block.fieldName,
            next as FormValues[keyof FormValues],
            { shouldValidate: false, shouldDirty: false, shouldTouch: false },
          );
        }
      } catch {
        // Evaluation error → leave value as-is.
      }
    }
  }, [compiled, values, setValue, enabled]);

  return useMemo<BlockState>(() => {
    const hidden = new Set<string>();
    const disabled = new Set<string>();
    const dynamicRequired = new Set<string>();
    if (!enabled) return { hidden, disabled, dynamicRequired };
    for (const block of compiled) {
      try {
        if (block.showWhen && !toBool(evaluate(block.showWhen, values))) hidden.add(block.fieldName);
        if (block.disableWhen && toBool(evaluate(block.disableWhen, values))) disabled.add(block.fieldName);
        if (block.requireWhen && toBool(evaluate(block.requireWhen, values))) dynamicRequired.add(block.fieldName);
      } catch {
        // Eval failure → fail-open (treat as not hidden, not disabled, not required).
      }
    }
    return { hidden, disabled, dynamicRequired };
  }, [compiled, values, enabled]);
}
