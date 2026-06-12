// Recursive, zn45-aligned form node contract (runtime shape).
//
// This is the SINGLE recursive discriminated union keyed on `type` that the
// rework converges on. It is reimplemented from the zn45 model (Angular) — only
// the model/contract is reused, never the components. See
// docs/superpowers/specs/2026-06-12-form-engine-rework-design.md §1.1/§4.
//
// Relationship to `../types/forms.ts`:
//   - `FormField` (in forms.ts) is the INPUT-LEAF member of this union and keeps
//     its historical runtime shape (keyed by `name`) so the 36 existing
//     consumers stay green. It is extended there with additive optionals
//     (`showOn`, `disabled`, `hidden`, `className`, `requiredIf`, `disabledIf`).
//   - This file adds the STRUCTURAL container nodes and the REPEATABLE nodes,
//     and the full declared `FormFieldType` superset (all ~35 zn45 types).
//   - `FormNode` is the recursive union: a tree whose leaves are `FormField`
//     (or repeatables) and whose branches are containers nesting `FormNode[]`.
//
// Phase 1 ships the contract (this file) + lowering + recursive Zod. Renderers
// for the structural nodes land in Phase 2; declared-but-unrendered types fall
// back to an "unsupported (coming soon)" placeholder.

import type { ShowOn } from './show-on';
import type { FormField } from '../types/forms';

/**
 * The full declared field-type superset (zn45 parity). The renderer implements
 * a subset today (see `FieldType` in ../types/forms.ts); the rest are declared
 * so the contract is stable and reaching parity is *adding renderers*.
 */
export type FormFieldType =
  // value inputs implemented today
  | 'text'
  | 'textarea'
  | 'number'
  | 'email'
  | 'password'
  | 'phone'
  | 'date'
  | 'datetime'
  | 'select'
  | 'multiselect'
  | 'radio'
  | 'checkbox'
  | 'switch'
  | 'file'
  | 'image'
  | 'signature'
  | 'address'
  | 'rich-text'
  | 'ai-suggest'
  | 'consent'
  | 'rating'
  | 'matrix'
  | 'group'
  // value inputs declared now, rendered later (roadmap)
  | 'time'
  | 'slider'
  | 'scanner'
  | 'map'
  | 'treeSelect'
  | 'autocomplete'
  | 'select-chips'
  | 'masked-text'
  | 'select-input'
  | 'selector'
  | 'file-picker'
  | 'multiple-upload'
  | 'editor'
  // non-value runtime helpers
  | 'calculate'
  | 'hidden';

/** Structural (no-value) node types. */
export type StructuralNodeType =
  | 'title'
  | 'section'
  | 'message'
  | 'row'
  | 'column'
  | 'accordion'
  | 'tabs'
  | 'wizard';

/** Repeatable (array-valued) node types whose row schema is `fields[]`. */
export type RepeatableNodeType = 'array' | 'table';

/** Every node type the contract knows about. */
export type AnyNodeType = FormFieldType | StructuralNodeType | RepeatableNodeType;

/** Layout/className carried by structural nodes (tailwind-flavoured strings). */
export interface NodeLayout {
  /** Tailwind/class string applied to the node wrapper (zn45 `tailwindcss`). */
  className?: string;
  /** Structured visibility for the whole container. */
  showOn?: ShowOn;
}

export interface TitleNode extends NodeLayout {
  type: 'title' | 'section';
  text: string;
  /** Visual weight of the heading. */
  variant?: 'title' | 'subtitle' | 'section';
}

export interface MessageNode extends NodeLayout {
  type: 'message';
  text: string;
  title?: string;
  severity?: 'info' | 'important' | 'alert' | 'minimalistic';
}

export interface RowNode extends NodeLayout {
  type: 'row';
  fields: FormNode[];
}

export interface ColumnSlot {
  fields: FormNode[];
  className?: string;
}

export interface ColumnNode extends NodeLayout {
  type: 'column';
  columns: ColumnSlot[];
}

export interface AccordionItem {
  header: string;
  fields: FormNode[];
}

export interface AccordionNode extends NodeLayout {
  type: 'accordion';
  items: AccordionItem[];
  multiple?: boolean;
  showProgress?: boolean;
}

export interface TabItem {
  key: string;
  header: string;
  fields: FormNode[];
}

export interface TabsNode extends NodeLayout {
  type: 'tabs';
  tabs: TabItem[];
}

export interface WizardStepNode {
  key: string;
  label: string;
  description?: string;
  icon?: string;
  fields: FormNode[];
  showOn?: ShowOn;
}

export interface WizardNode extends NodeLayout {
  type: 'wizard';
  /** The value namespace key for the wizard (optional; steps are flattened). */
  name?: string;
  steps: WizardStepNode[];
  orientation?: 'horizontal' | 'vertical';
  stepperStyle?: 'default' | 'numbered' | 'card';
  allowBackNavigation?: boolean;
  allowStepNavigation?: boolean;
  validateOnNext?: boolean;
  summary?: { enabled?: boolean };
}

/** A repeatable group: its inline `fields[]` is the row schema, instantiated N times. */
export interface RepeatableNode extends NodeLayout {
  type: RepeatableNodeType;
  /** Value key — the response holds an array of row objects under this name. */
  name: string;
  label?: string;
  fields: FormNode[];
  minItems?: number;
  maxItems?: number;
  sortable?: boolean;
  collapsible?: boolean;
  showIndex?: boolean;
  confirmDelete?: boolean;
  addButtonLabel?: string;
  removeButtonLabel?: string;
}

/** A structural (no-value) container or display node. */
export type ContainerNode =
  | TitleNode
  | MessageNode
  | RowNode
  | ColumnNode
  | AccordionNode
  | TabsNode
  | WizardNode;

/**
 * The recursive form node union. `FormField` (input leaf) + repeatables carry a
 * value; containers nest `FormNode[]`. This is THE contract boundary between
 * authoring, storage and rendering.
 */
export type FormNode = FormField | ContainerNode | RepeatableNode;

// ---------------------------------------------------------------------------
// Type guards — used by lowering, the recursive Zod, and the renderer walk.
// ---------------------------------------------------------------------------

const STRUCTURAL_TYPES: ReadonlySet<string> = new Set<StructuralNodeType>([
  'title',
  'section',
  'message',
  'row',
  'column',
  'accordion',
  'tabs',
  'wizard',
]);

const REPEATABLE_TYPES: ReadonlySet<string> = new Set<RepeatableNodeType>([
  'array',
  'table',
]);

export function isStructuralNode(node: { type: string }): node is ContainerNode {
  return STRUCTURAL_TYPES.has(node.type);
}

export function isRepeatableNode(node: { type: string }): node is RepeatableNode {
  return REPEATABLE_TYPES.has(node.type);
}

/** A value-bearing node is anything that is neither a pure structural container. */
export function isValueNode(node: { type: string }): node is FormField | RepeatableNode {
  return !STRUCTURAL_TYPES.has(node.type);
}

/**
 * Return the direct child node arrays of a container (for the recursive walk).
 * Empty for leaves/repeatable-rows handled by their own walker.
 */
export function childNodeGroups(node: FormNode): FormNode[][] {
  switch (node.type) {
    case 'row':
      return [(node as RowNode).fields];
    case 'column':
      return (node as ColumnNode).columns.map((c) => c.fields);
    case 'accordion':
      return (node as AccordionNode).items.map((i) => i.fields);
    case 'tabs':
      return (node as TabsNode).tabs.map((t) => t.fields);
    case 'wizard':
      return (node as WizardNode).steps.map((s) => s.fields);
    case 'array':
    case 'table':
      return [(node as RepeatableNode).fields];
    default:
      return [];
  }
}

/**
 * Collect the TOP-LEVEL value nodes of a tree: every leaf `FormField` and every
 * `RepeatableNode`, descending through layout containers (row/column/accordion/
 * tabs/wizard) but NOT into a repeatable's row schema (a repeatable owns a single
 * array value at its `name`; its inner fields are namespaced under it). This is
 * the right granularity for defaults, submit cleanup, and visibility — the flat
 * form value namespace.
 */
export function collectValueNodes(nodes: FormNode[]): Array<FormField | RepeatableNode> {
  const out: Array<FormField | RepeatableNode> = [];
  const visit = (list: FormNode[]) => {
    for (const node of list) {
      if (isRepeatableNode(node)) {
        out.push(node);
      } else if (isStructuralNode(node)) {
        for (const group of childNodeGroups(node)) visit(group);
      } else {
        out.push(node);
      }
    }
  };
  visit(nodes);
  return out;
}

/**
 * Walk the whole tree and yield every value-bearing leaf field (`FormField`),
 * descending through containers. Repeatable row-schemas are yielded too (their
 * own leaves), since a rename/reference pass needs them. Order is pre-order.
 */
export function walkLeafFields(nodes: FormNode[]): FormField[] {
  const out: FormField[] = [];
  const visit = (list: FormNode[]) => {
    for (const node of list) {
      if (isStructuralNode(node)) {
        for (const group of childNodeGroups(node)) visit(group);
      } else if (isRepeatableNode(node)) {
        for (const group of childNodeGroups(node)) visit(group);
      } else {
        out.push(node);
      }
    }
  };
  visit(nodes);
  return out;
}
