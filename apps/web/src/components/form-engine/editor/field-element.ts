// Form Engine — Editor field-element helpers.
//
// Pure functions over the `FieldElement[]` schema the Editor mutates. No React,
// no I/O — kept separate so the reducer-style mutations are unit-testable in
// isolation. Restored from the proven master editor (logic reference) and kept
// in lockstep with the rebuilt `@ga10/shared` contracts (section sentinel
// `{ type:'title', text, style:'section' }` + 14-type `LeafField`).

import {
  isLeafField,
  isSectionSentinel,
  type FieldElement,
  type FormEngineFieldType,
  type LeafField,
  type SectionSentinel,
} from '@ga10/shared';

/** A field element augmented with a client-stable id for drag/list keys. */
export interface EditorElement {
  /** Client-only stable id. NOT persisted — `uid`/`key` are the wire identity. */
  cid: string;
  element: FieldElement;
}

let cidCounter = 0;

/** Mint a process-unique client id for a list row. */
export function nextCid(): string {
  cidCounter += 1;
  return `fe-el-${cidCounter}`;
}

/** Wrap a raw schema array into editor elements with stable client ids. */
export function toEditorElements(schema: FieldElement[]): EditorElement[] {
  return schema.map((element) => ({ cid: nextCid(), element }));
}

/** Strip the client ids back out to the persistable schema array. */
export function toSchema(elements: EditorElement[]): FieldElement[] {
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

/** PrimeReact icon class (`pi pi-*`) for any element (section or leaf). */
export function elementIcon(element: FieldElement): string {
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
 * Build a fresh leaf field of the given type with a non-colliding key.
 * `calculate`/`hidden` start `hidden: true` — they have no input UI.
 */
export function makeLeafField(
  type: FormEngineFieldType,
  existingKeys: ReadonlySet<string>,
): LeafField {
  let n = 1;
  let key = `${type}_${n}`;
  while (existingKeys.has(key)) {
    n += 1;
    key = `${type}_${n}`;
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

/** Every leaf `key` currently in use (for collision-free naming). */
export function collectKeys(elements: EditorElement[]): Set<string> {
  const keys = new Set<string>();
  for (const { element } of elements) {
    if (isLeafField(element)) keys.add(element.key);
  }
  return keys;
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

/** Deep-clone a field element (used by duplicate). */
export function cloneElement(element: FieldElement): FieldElement {
  return JSON.parse(JSON.stringify(element)) as FieldElement;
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
export function displayLabel(element: FieldElement): string {
  if (isSectionSentinel(element)) return element.text || '';
  return element.label || element.key;
}

/** Read a field's effective required flag from its validators. */
export function isRequired(element: FieldElement): boolean {
  return isLeafField(element) ? element.validators?.required === true : false;
}
