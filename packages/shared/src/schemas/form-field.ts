// Recursive runtime Zod for the zn45-aligned form node contract.
//
// `resolver.parseFields` validates the stored `form_definition.fields` against
// `formNodeArraySchema` and THROWS on mismatch — so a bad publish fails at
// resolve time, never silently at render. Leaves reuse `formFieldSchema` (the
// existing tolerant renderer schema); structural/repeatable containers recurse
// via `z.lazy`. See nodes.ts for the matching TypeScript contract.

import { z } from 'zod';
import { formFieldSchema } from './forms';

// ─── Structured showOn ───────────────────────────────────────────────────────

export const showOnOperatorSchema = z.enum([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'empty',
  'present',
  'startsWith',
  'endsWith',
  'contains',
]);

export const showOnConditionSchema = z
  .object({
    field: z.string().min(1),
    operator: showOnOperatorSchema,
    value: z.unknown().optional(),
  })
  .strict();

// Recursive node: a condition OR an AND/OR group.
export const showOnNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z.union([showOnConditionSchema, showOnGroupSchema]),
);

export const showOnGroupSchema: z.ZodTypeAny = z
  .object({
    op: z.enum(['AND', 'OR']),
    conditions: z.array(showOnNodeSchema),
  })
  .strict();

export const showOnSchema = z
  .object({ condition: showOnNodeSchema })
  .strict();

// ─── Structural / repeatable container nodes (recurse into formNodeSchema) ─────

const layout = {
  className: z.string().optional(),
  showOn: showOnSchema.optional(),
};

const titleNodeSchema = z
  .object({
    type: z.enum(['title', 'section']),
    text: z.string(),
    variant: z.enum(['title', 'subtitle', 'section']).optional(),
    ...layout,
  })
  .strict();

const messageNodeSchema = z
  .object({
    type: z.literal('message'),
    text: z.string(),
    title: z.string().optional(),
    severity: z.enum(['info', 'important', 'alert', 'minimalistic']).optional(),
    ...layout,
  })
  .strict();

const rowNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({ type: z.literal('row'), fields: z.array(formNodeSchema), ...layout })
    .strict(),
);

const columnNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      type: z.literal('column'),
      columns: z.array(
        z.object({ fields: z.array(formNodeSchema), className: z.string().optional() }).strict(),
      ),
      ...layout,
    })
    .strict(),
);

const accordionNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      type: z.literal('accordion'),
      items: z.array(
        z.object({ header: z.string(), fields: z.array(formNodeSchema) }).strict(),
      ),
      multiple: z.boolean().optional(),
      showProgress: z.boolean().optional(),
      ...layout,
    })
    .strict(),
);

const tabsNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      type: z.literal('tabs'),
      tabs: z.array(
        z
          .object({ key: z.string(), header: z.string(), fields: z.array(formNodeSchema) })
          .strict(),
      ),
      ...layout,
    })
    .strict(),
);

const wizardNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      type: z.literal('wizard'),
      name: z.string().optional(),
      steps: z.array(
        z
          .object({
            key: z.string(),
            label: z.string(),
            description: z.string().optional(),
            icon: z.string().optional(),
            fields: z.array(formNodeSchema),
            showOn: showOnSchema.optional(),
          })
          .strict(),
      ),
      orientation: z.enum(['horizontal', 'vertical']).optional(),
      stepperStyle: z.enum(['default', 'numbered', 'card']).optional(),
      allowBackNavigation: z.boolean().optional(),
      allowStepNavigation: z.boolean().optional(),
      validateOnNext: z.boolean().optional(),
      summary: z.object({ enabled: z.boolean().optional() }).strict().optional(),
      ...layout,
    })
    .strict(),
);

const repeatableNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      type: z.enum(['array', 'table']),
      name: z.string().min(1),
      label: z.string().optional(),
      fields: z.array(formNodeSchema),
      minItems: z.number().int().nonnegative().optional(),
      maxItems: z.number().int().nonnegative().optional(),
      sortable: z.boolean().optional(),
      collapsible: z.boolean().optional(),
      showIndex: z.boolean().optional(),
      confirmDelete: z.boolean().optional(),
      addButtonLabel: z.string().optional(),
      removeButtonLabel: z.string().optional(),
      ...layout,
    })
    .strict(),
);

/**
 * The recursive form node union. Structural/repeatable containers are tried
 * BEFORE the tolerant leaf `formFieldSchema` (which requires `name` + a known
 * `type`), so a `row`/`column`/etc. node is matched as a container, not a leaf.
 */
export const formNodeSchema: z.ZodTypeAny = z.lazy(() =>
  z.union([
    titleNodeSchema,
    messageNodeSchema,
    rowNodeSchema,
    columnNodeSchema,
    accordionNodeSchema,
    tabsNodeSchema,
    wizardNodeSchema,
    repeatableNodeSchema,
    formFieldSchema,
  ]),
);

/** The top-level validated shape of `form_definition.fields`. */
export const formNodeArraySchema = z.array(formNodeSchema);
