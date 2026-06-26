// Form Engine — Editor field-element helpers.
//
// Pure functions over the `FieldElement[]` schema the Editor mutates. No React,
// no I/O — kept separate so the reducer-style mutations are unit-testable in
// isolation. Restored from the proven master editor (logic reference) and kept
// in lockstep with the rebuilt `@ga10/shared` contracts (section sentinel
// `{ type:'title', text, style:'section' }` + 14-type `LeafField`).

import {
  isAuthoringContainer,
  isLeafField,
  isSectionSentinel,
  type AuthoringContainer,
  type FormElement,
  type FormEngineFieldType,
  type LeafField,
  type SectionSentinel,
} from '@ga10/shared';

/** A field element augmented with a client-stable id for drag/list keys. */
export interface EditorElement {
  /** Client-only stable id. NOT persisted — `uid`/`key` are the wire identity. */
  cid: string;
  /** A leaf field, a section sentinel, or a (recursive) layout container. */
  element: FormElement;
}

let cidCounter = 0;

/** Mint a process-unique client id for a list row. */
export function nextCid(): string {
  cidCounter += 1;
  return `fe-el-${cidCounter}`;
}

/** Wrap a raw schema array into editor elements with stable client ids. */
export function toEditorElements(schema: FormElement[]): EditorElement[] {
  return schema.map((element) => ({ cid: nextCid(), element }));
}

/** Strip the client ids back out to the persistable schema array. */
export function toSchema(elements: EditorElement[]): FormElement[] {
  return elements.map((e) => e.element);
}

/** Generate an 8-char hex uid (stable field identity). */
export function generateUid(): string {
  let hex = '';
  for (let i = 0; i < 8; i += 1) {
    hex += Math.floor(Math.random() * 16).toString(16);
  }
  return hex;
}

/** A leaf field type the add-field menu offers, with its grouping + icon. */
export interface FieldTypeCatalogEntry {
  type: FormEngineFieldType;
  /** i18n key suffix under `formEngine.editor.fieldType`. */
  labelKey: string;
  /** PrimeReact icon class (`pi pi-*`). */
  icon: string;
  /** Add-field menu group (spec §6.6 buckets). */
  group: 'basic' | 'choice' | 'media' | 'advanced';
}

/**
 * The 14 leaf field types selectable in the add-field menu + the field-type
 * dropdown (spec §6.6), with their PrimeReact icons and add-menu groupings.
 */
export const FIELD_TYPE_CATALOG: ReadonlyArray<FieldTypeCatalogEntry> = [
  { type: 'text', labelKey: 'text', icon: 'pi pi-pencil', group: 'basic' },
  { type: 'textarea', labelKey: 'textarea', icon: 'pi pi-align-left', group: 'basic' },
  { type: 'number', labelKey: 'number', icon: 'pi pi-hashtag', group: 'basic' },
  { type: 'datetime', labelKey: 'datetime', icon: 'pi pi-calendar', group: 'basic' },
  { type: 'select', labelKey: 'select', icon: 'pi pi-chevron-circle-down', group: 'choice' },
  { type: 'multiselect', labelKey: 'multiselect', icon: 'pi pi-list-check', group: 'choice' },
  { type: 'radio', labelKey: 'radio', icon: 'pi pi-circle', group: 'choice' },
  { type: 'checkbox', labelKey: 'checkbox', icon: 'pi pi-check-square', group: 'choice' },
  { type: 'rating', labelKey: 'rating', icon: 'pi pi-star', group: 'choice' },
  { type: 'upload', labelKey: 'upload', icon: 'pi pi-upload', group: 'media' },
  { type: 'editor', labelKey: 'editor', icon: 'pi pi-file-edit', group: 'media' },
  { type: 'message', labelKey: 'message', icon: 'pi pi-info-circle', group: 'media' },
  { type: 'multiple-upload', labelKey: 'multipleUpload', icon: 'pi pi-images', group: 'media' },
  { type: 'map', labelKey: 'map', icon: 'pi pi-map-marker', group: 'media' },
  // Tier-2 types pulled forward from the zn45 roadmap (D-09 → implemented).
  { type: 'time', labelKey: 'time', icon: 'pi pi-clock', group: 'basic' },
  { type: 'masked-text', labelKey: 'maskedText', icon: 'pi pi-id-card', group: 'basic' },
  { type: 'autocomplete', labelKey: 'autocomplete', icon: 'pi pi-search', group: 'choice' },
  { type: 'select-input', labelKey: 'selectInput', icon: 'pi pi-sitemap', group: 'choice' },
  { type: 'slider', labelKey: 'slider', icon: 'pi pi-sliders-h', group: 'advanced' },
  { type: 'calculate', labelKey: 'calculate', icon: 'pi pi-calculator', group: 'advanced' },
  { type: 'hidden', labelKey: 'hidden', icon: 'pi pi-eye-slash', group: 'advanced' },
];

/** Field types whose options are catalog/inline backed (spec §6.6). */
export const CHOICE_FIELD_TYPES: ReadonlySet<FormEngineFieldType> = new Set([
  'select',
  'multiselect',
  'radio',
]);

/** True when this field type carries a choice list (catalog or inline). */
export function isChoiceField(type: FormEngineFieldType): boolean {
  return CHOICE_FIELD_TYPES.has(type);
}

/** PrimeReact icon class (`pi pi-*`) for any element (container, section, or leaf). */
export function elementIcon(element: FormElement): string {
  if (isAuthoringContainer(element)) {
    const c = CONTAINER_TYPE_CATALOG.find((e) => e.type === element.type);
    return c ? c.icon : 'pi pi-clone';
  }
  if (isSectionSentinel(element)) return 'pi pi-bars';
  const entry = FIELD_TYPE_CATALOG.find((e) => e.type === element.type);
  return entry ? entry.icon : 'pi pi-question-circle';
}

/** PrimeReact icon class for a bare field type (used by the add-field menu). */
export function fieldTypeIcon(type: FormEngineFieldType): string {
  const entry = FIELD_TYPE_CATALOG.find((e) => e.type === type);
  return entry ? entry.icon : 'pi pi-question-circle';
}

/**
 * i18n key suffix (under `formEngine.editor.fieldType`) for a field type. Tier-2
 * types use hyphens in their `type` (e.g. `masked-text`) but camelCase message
 * keys (`maskedText`), so callers must map through the catalog rather than pass
 * the raw type to `t()` — otherwise next-intl raises MISSING_MESSAGE.
 */
export function fieldTypeLabelKey(type: string): string {
  const entry = FIELD_TYPE_CATALOG.find((e) => e.type === type);
  return entry ? entry.labelKey : type;
}

/**
 * Build a fresh leaf field of the given type with a non-colliding key.
 * `calculate`/`hidden` start `hidden: true` — they have no input UI.
 */
export function makeLeafField(
  type: FormEngineFieldType,
  existingKeys: ReadonlySet<string>,
): LeafField {
  // Key base must satisfy the key convention (lowercase letters/digits/underscores,
  // start with a letter) — sanitise hyphenated types like `masked-text` → `masked_text`.
  const base = type.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  let n = 1;
  let key = `${base}_${n}`;
  while (existingKeys.has(key)) {
    n += 1;
    key = `${base}_${n}`;
  }
  const field: LeafField = { type, key, uid: generateUid(), label: '' };
  if (type === 'calculate') {
    field.hidden = true;
    field.calculation = '';
  }
  if (type === 'hidden') field.hidden = true;
  return field;
}

/** Build a fresh section sentinel. */
export function makeSectionSentinel(): SectionSentinel {
  return { type: 'title', text: '', style: 'section' };
}

// ─── Layout containers (recursive nesting, R11) ──────────────────────────────

/** The child-element slots of a container (row/column/accordion/tabs/wizard). */
export function containerChildGroups(c: AuthoringContainer): FormElement[][] {
  switch (c.type) {
    case 'row':
      return [c.fields];
    case 'column':
      return c.columns.map((s) => s.fields);
    case 'accordion':
      return c.items.map((s) => s.fields);
    case 'tabs':
      return c.tabs.map((s) => s.fields);
    case 'wizard':
      return c.steps.map((s) => s.fields);
  }
}

/** All descendant elements of a container, flattened (pre-order). */
export function flattenContainer(c: AuthoringContainer): FormElement[] {
  const out: FormElement[] = [];
  for (const group of containerChildGroups(c)) {
    for (const el of group) {
      out.push(el);
      if (isAuthoringContainer(el)) out.push(...flattenContainer(el));
    }
  }
  return out;
}

function collectKeysInto(list: FormElement[], keys: Set<string>): void {
  for (const el of list) {
    if (isAuthoringContainer(el)) {
      for (const group of containerChildGroups(el)) collectKeysInto(group, keys);
    } else if (isLeafField(el)) {
      keys.add(el.key);
    }
  }
}

/** Every leaf `key` currently in use, descending into containers (collision-free naming). */
export function collectKeys(elements: EditorElement[]): Set<string> {
  const keys = new Set<string>();
  collectKeysInto(
    elements.map((e) => e.element),
    keys,
  );
  return keys;
}

/** Container types offered in the editor's "group into…" action. */
export const CONTAINER_TYPE_CATALOG: ReadonlyArray<{
  type: AuthoringContainer['type'];
  labelKey: string;
  icon: string;
}> = [
  { type: 'row', labelKey: 'row', icon: 'pi pi-arrows-h' },
  { type: 'accordion', labelKey: 'accordion', icon: 'pi pi-chevron-down' },
  { type: 'tabs', labelKey: 'tabs', icon: 'pi pi-folder' },
  { type: 'wizard', labelKey: 'wizard', icon: 'pi pi-directions' },
];

/** Build a container of `type` holding `children` in its first slot. */
export function makeContainer(
  type: AuthoringContainer['type'],
  children: FormElement[],
): AuthoringContainer {
  switch (type) {
    case 'row':
      return { type: 'row', fields: children };
    case 'column':
      return { type: 'column', columns: [{ fields: children }] };
    case 'accordion':
      return { type: 'accordion', items: [{ header: '', fields: children }] };
    case 'tabs':
      return { type: 'tabs', tabs: [{ key: generateUid(), header: '', fields: children }] };
    case 'wizard':
      return { type: 'wizard', steps: [{ key: generateUid(), label: '', fields: children }] };
  }
}

/**
 * Wrap the selected top-level elements (by cid) into a new container of `type`,
 * inserted at the position of the first selected element. Selected elements are
 * removed from the top level and become the container's children (order kept).
 */
export function wrapInContainer(
  elements: EditorElement[],
  cids: ReadonlySet<string>,
  type: AuthoringContainer['type'],
): EditorElement[] {
  if (cids.size === 0) return elements;
  const firstIdx = elements.findIndex((e) => cids.has(e.cid));
  if (firstIdx < 0) return elements;
  const children = elements.filter((e) => cids.has(e.cid)).map((e) => e.element);
  const container: EditorElement = { cid: nextCid(), element: makeContainer(type, children) };
  const out: EditorElement[] = [];
  let inserted = false;
  for (const e of elements) {
    if (cids.has(e.cid)) {
      if (!inserted) {
        out.push(container);
        inserted = true;
      }
      continue;
    }
    out.push(e);
  }
  return out;
}

/** Replace a container element (by cid) with its flattened children at the top level. */
export function unwrapContainer(elements: EditorElement[], cid: string): EditorElement[] {
  const idx = elements.findIndex((e) => e.cid === cid);
  const target = elements[idx];
  if (idx < 0 || !target || !isAuthoringContainer(target.element)) return elements;
  const children = flattenContainer(target.element).map((element) => ({ cid: nextCid(), element }));
  return [...elements.slice(0, idx), ...children, ...elements.slice(idx + 1)];
}

/**
 * Mint a non-colliding copy of a leaf key (`x` → `x_copy`, `x_copy_2`, …) so a
 * Duplicate never produces a publish-blocking key clash.
 */
export function uniqueCopyKey(
  baseKey: string,
  existingKeys: ReadonlySet<string>,
): string {
  let candidate = `${baseKey}_copy`;
  if (!existingKeys.has(candidate)) return candidate;
  let n = 2;
  candidate = `${baseKey}_copy_${n}`;
  while (existingKeys.has(candidate)) {
    n += 1;
    candidate = `${baseKey}_copy_${n}`;
  }
  return candidate;
}

/** Deep-clone a form element (used by duplicate); handles nested containers. */
export function cloneElement(element: FormElement): FormElement {
  return JSON.parse(JSON.stringify(element)) as FormElement;
}

/** A node in the structure tree: a section and the leaf fields under it. */
export interface StructureNode {
  /** The section sentinel element id, or `null` for the implicit top group. */
  cid: string | null;
  section: SectionSentinel | null;
  /** Leaf field rows belonging to this section, in document order. */
  fields: EditorElement[];
}

/**
 * Group the flat element list into structure-tree nodes. Section sentinels
 * are flat (no end markers): each sentinel opens a new node; leaves before
 * the first sentinel land in an implicit `cid: null` node.
 */
export function buildStructureTree(elements: EditorElement[]): StructureNode[] {
  const nodes: StructureNode[] = [];
  let current: StructureNode = { cid: null, section: null, fields: [] };
  for (const el of elements) {
    if (isSectionSentinel(el.element)) {
      if (current.section !== null || current.fields.length > 0) {
        nodes.push(current);
      }
      current = { cid: el.cid, section: el.element, fields: [] };
    } else {
      current.fields.push(el);
    }
  }
  nodes.push(current);
  return nodes;
}

/** Resolve a label/section i18n value for display in the editor list. */
export function displayLabel(element: FormElement): string {
  if (isAuthoringContainer(element)) return '';
  if (isSectionSentinel(element)) return element.text || '';
  return element.label || element.key;
}

/** Read a field's effective required flag from its validators. */
export function isRequired(element: FormElement): boolean {
  return isLeafField(element) ? element.validators?.required === true : false;
}
