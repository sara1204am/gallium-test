'use client';

// Recursive renderer for the zn45-aligned node tree (REQUIREMENTS R9).
//
// Walks a `FormNode[]` and renders structural containers (row / column /
// accordion / tabs / title / message) and the `wizard` stepper recursively,
// delegating every value-bearing LEAF to the existing `<FieldRow>`. Leaf fields
// register with react-hook-form by their `name` regardless of nesting depth, so
// the flat response schema is unchanged — containers are pure layout.
//
// `array` / `table` repeatables require value-name prefixing through the field
// components and are rendered as an explicit "coming soon" placeholder for now
// (the contract + recursive Zod already model them; renderer deferred — see
// docs/form-engine-rework/DECISIONS.md). Wizard nests flat-named leaves, so it
// needs no prefixing and is rendered fully.

import { useState } from 'react';
import type {
  AccordionNode,
  ColumnNode,
  FormField,
  FormNode,
  MessageNode,
  RepeatableNode,
  RowNode,
  TabsNode,
  TitleNode,
  WizardNode,
} from '@ga10/shared';
import { walkLeafFields } from '@ga10/shared';
import type {
  Control,
  FieldErrors,
  UseFormSetValue,
  UseFormTrigger,
} from 'react-hook-form';
import { FieldRow } from './FieldRow';
import type { CatalogOption, FormValues } from './types';

/** Shared rendering context threaded through the recursive walk. */
export interface NodeRenderCtx {
  control: Control<FormValues>;
  errors: FieldErrors<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  trigger: UseFormTrigger<FormValues>;
  catalogs?: Record<string, CatalogOption[]>;
  enableAiSuggest: boolean;
  submitting?: boolean;
  isHidden: (name: string) => boolean;
  isDisabled: (name: string) => boolean;
  dynamicRequired: Set<string>;
}

/** Container node types that own child slots (everything else is a leaf). */
const CONTAINER_TYPES = new Set([
  'row',
  'column',
  'accordion',
  'tabs',
  'wizard',
  'array',
  'table',
]);

/** Structural display nodes that carry `text` (not a value leaf). */
function isStructuralText(node: FormNode): node is TitleNode | MessageNode {
  return (
    (node.type === 'title' || node.type === 'message') &&
    typeof (node as TitleNode | MessageNode).text === 'string' &&
    // a lowered leaf section/message carries `name`; a structural one does not
    (node as { name?: string }).name === undefined
  );
}

function keyFor(node: FormNode, i: number): string {
  const named = node as { name?: string; key?: string };
  return named.name ?? named.key ?? `${node.type}-${i}`;
}

export function FormNodes({ nodes, ctx }: { nodes: FormNode[]; ctx: NodeRenderCtx }) {
  return (
    <>
      {nodes.map((node, i) => (
        <FormNodeView key={keyFor(node, i)} node={node} ctx={ctx} />
      ))}
    </>
  );
}

function FormNodeView({ node, ctx }: { node: FormNode; ctx: NodeRenderCtx }) {
  // Structural display text nodes (container-authored title/message).
  if (isStructuralText(node)) {
    if (node.type === 'message') {
      const m = node as MessageNode;
      return (
        <div className={`ga10-node-message ga10-node-message--${m.severity ?? 'info'}`} role="note">
          {m.title && <strong className="ga10-node-message-title">{m.title}</strong>}
          <span>{m.text}</span>
        </div>
      );
    }
    const tt = node as TitleNode;
    return <h3 className={`ga10-node-title ga10-node-title--${tt.variant ?? 'section'}`}>{tt.text}</h3>;
  }

  if (!CONTAINER_TYPES.has(node.type)) {
    // Value-bearing leaf (or a lowered section/message/hidden leaf).
    const f = node as FormField;
    if (ctx.isHidden(f.name)) return null;
    const eff = ctx.dynamicRequired.has(f.name) ? { ...f, required: true } : f;
    return (
      <FieldRow
        field={eff}
        control={ctx.control}
        errors={ctx.errors}
        setValue={ctx.setValue}
        disabled={ctx.submitting || ctx.isDisabled(f.name)}
        enableAiSuggest={ctx.enableAiSuggest}
        catalogs={ctx.catalogs}
      />
    );
  }

  switch (node.type) {
    case 'row': {
      const n = node as RowNode;
      return (
        <div className={`ga10-row ${n.className ?? ''}`.trim()}>
          <FormNodes nodes={n.fields} ctx={ctx} />
        </div>
      );
    }
    case 'column': {
      const n = node as ColumnNode;
      return (
        <div className={`ga10-columns ${n.className ?? ''}`.trim()}>
          {n.columns.map((col, ci) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static layout slots have no stable id
            <div className={`ga10-col ${col.className ?? ''}`.trim()} key={ci}>
              <FormNodes nodes={col.fields} ctx={ctx} />
            </div>
          ))}
        </div>
      );
    }
    case 'accordion': {
      const n = node as AccordionNode;
      return (
        <div className="ga10-accordion">
          {n.items.map((item, ii) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static layout slots have no stable id
            <details className="ga10-accordion-item" key={ii} open={ii === 0}>
              <summary className="ga10-accordion-header">{item.header}</summary>
              <div className="ga10-accordion-body">
                <FormNodes nodes={item.fields} ctx={ctx} />
              </div>
            </details>
          ))}
        </div>
      );
    }
    case 'tabs':
      return <TabsView node={node as TabsNode} ctx={ctx} />;
    case 'wizard':
      return <WizardView node={node as WizardNode} ctx={ctx} />;
    case 'array':
    case 'table': {
      const n = node as RepeatableNode;
      return (
        <div className="ga10-repeatable ga10-repeatable--unsupported" data-name={n.name} role="note">
          <span className="form-field-unsupported">
            (repeatable &quot;{n.type}&quot; renderer coming soon)
          </span>
        </div>
      );
    }
    default:
      return null;
  }
}

function TabsView({ node, ctx }: { node: TabsNode; ctx: NodeRenderCtx }) {
  const [active, setActive] = useState(0);
  return (
    <div className="ga10-tabs">
      <div className="ga10-tabs-bar" role="tablist">
        {node.tabs.map((tab, ti) => (
          <button
            type="button"
            role="tab"
            aria-selected={ti === active}
            className={`ga10-tab${ti === active ? ' ga10-tab--active' : ''}`}
            key={tab.key}
            onClick={() => setActive(ti)}
          >
            {tab.header}
          </button>
        ))}
      </div>
      {node.tabs.map((tab, ti) => (
        <div
          key={tab.key}
          role="tabpanel"
          hidden={ti !== active}
          className="ga10-tab-panel"
        >
          <FormNodes nodes={tab.fields} ctx={ctx} />
        </div>
      ))}
    </div>
  );
}

function WizardView({ node, ctx }: { node: WizardNode; ctx: NodeRenderCtx }) {
  const [step, setStep] = useState(0);
  const steps = node.steps;
  const current = steps[step];
  const isLast = step === steps.length - 1;

  async function next() {
    // Per-step validation gate: when validateOnNext, validate the visible leaf
    // fields of the current step before advancing.
    if (node.validateOnNext && current) {
      const names = walkLeafFields(current.fields).map((f) => f.name);
      const ok = await ctx.trigger(names);
      if (!ok) return;
    }
    setStep((s) => Math.min(s + 1, steps.length - 1));
  }
  function back() {
    if (node.allowBackNavigation === false) return;
    setStep((s) => Math.max(s - 1, 0));
  }

  return (
    <div className={`ga10-wizard ga10-wizard--${node.orientation ?? 'horizontal'}`}>
      <ol className="ga10-wizard-stepper">
        {steps.map((s, si) => (
          <li
            key={s.key}
            className={`ga10-wizard-step-marker${si === step ? ' ga10-wizard-step-marker--active' : ''}${
              si < step ? ' ga10-wizard-step-marker--done' : ''
            }`}
            aria-current={si === step ? 'step' : undefined}
          >
            {node.allowStepNavigation ? (
              <button type="button" className="ga10-wizard-step-btn" onClick={() => setStep(si)}>
                {s.label}
              </button>
            ) : (
              <span>{s.label}</span>
            )}
          </li>
        ))}
      </ol>
      {current && (
        <div className="ga10-wizard-panel">
          <FormNodes nodes={current.fields} ctx={ctx} />
        </div>
      )}
      <div className="ga10-wizard-nav">
        <button
          type="button"
          className="ga10-wizard-back"
          onClick={back}
          disabled={step === 0 || node.allowBackNavigation === false}
        >
          Back
        </button>
        {!isLast && (
          <button type="button" className="ga10-wizard-next" onClick={next}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}
