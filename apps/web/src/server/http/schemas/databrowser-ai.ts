import { z } from 'zod';

// Field descriptor — server-side whitelist. The route enforces that every
// `name` matches a column from the registered module schema before invoking
// the LLM. Hint and enumValues are optional contextual clues.
export const aiFieldDescriptorSchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(['text', 'number', 'date', 'enum']),
  hint: z.string().max(120).optional(),
  enumValues: z.array(z.string().max(80)).max(40).optional(),
}).strict();

export const nlFilterInputSchema = z.object({
  module: z.string().min(1).max(60),
  question: z.string().min(2).max(500),
  language: z.string().max(8).optional(),
  allowedFields: z.array(aiFieldDescriptorSchema).min(1).max(50),
}).strict();
export type NlFilterRequest = z.infer<typeof nlFilterInputSchema>;

export const columnsSuggestInputSchema = z.object({
  module: z.string().min(1).max(60),
  intent: z.string().min(2).max(500),
  language: z.string().max(8).optional(),
  allowedColumns: z.array(z.object({
    key: z.string().min(1).max(80),
    header: z.string().min(1).max(120),
    type: z.string().max(20).optional(),
  })).min(1).max(50),
}).strict();
export type ColumnsSuggestRequest = z.infer<typeof columnsSuggestInputSchema>;

export const sortSuggestInputSchema = z.object({
  module: z.string().min(1).max(60),
  intent: z.string().min(2).max(500),
  sortableColumns: z.array(z.object({
    key: z.string().min(1).max(80),
    header: z.string().min(1).max(120),
    type: z.string().max(20).optional(),
  })).min(1).max(50),
}).strict();
export type SortSuggestRequest = z.infer<typeof sortSuggestInputSchema>;

export const summaryInputSchema = z.object({
  module: z.string().min(1).max(60),
  intent: z.string().min(2).max(500),
  language: z.string().max(8).optional(),
  // Aggregate-only: client must compute counts/breakdowns; raw rows MUST NOT
  // travel through this endpoint (Cmd-K data-leak rule).
  totalCount: z.number().int().nonnegative(),
  breakdowns: z.array(z.object({
    field: z.string().min(1).max(80),
    topValues: z.array(z.object({
      value: z.string().max(120),
      count: z.number().int().nonnegative(),
    })).max(8),
  })).max(4),
}).strict();
export type SummaryRequest = z.infer<typeof summaryInputSchema>;

export const statsInputSchema = z.object({
  model: z.enum(['beneficiary']),
  columns: z.array(z.string().min(1).max(60)).min(1).max(10),
}).strict();
export type StatsRequest = z.infer<typeof statsInputSchema>;

export const presetsInputSchema = z.object({
  module: z.string().min(1).max(60),
  language: z.string().max(8).optional(),
  allowedFields: z.array(aiFieldDescriptorSchema).min(1).max(50),
}).strict();
export type PresetsRequest = z.infer<typeof presetsInputSchema>;

export const filterSuggestionsInputSchema = z.object({
  module: z.string().min(1).max(60),
  query: z.string().min(1).max(500),
  language: z.string().max(8).optional(),
  allowedFields: z.array(aiFieldDescriptorSchema).min(1).max(50),
}).strict();
export type FilterSuggestionsRequest = z.infer<typeof filterSuggestionsInputSchema>;

export const emptyStateSuggestInputSchema = filterSuggestionsInputSchema;
export type EmptyStateSuggestRequest = FilterSuggestionsRequest;

const filterGroupInputSchema = z.object({
  operator: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(z.object({
    field: z.string().min(1).max(80),
    op: z.enum(['eq', 'neq', 'contains', 'not_contains', 'gt', 'lt', 'gte', 'lte']),
    value: z.string().max(200),
  })).min(1).max(6),
});

export const filterExtendInputSchema = z.object({
  module: z.string().min(1).max(60),
  language: z.string().max(8).optional(),
  allowedFields: z.array(aiFieldDescriptorSchema).min(1).max(50),
  currentGroups: z.array(filterGroupInputSchema).max(5),
}).strict();
export type FilterExtendRequest = z.infer<typeof filterExtendInputSchema>;

export const explainRowInputSchema = z.object({
  module: z.string().min(1).max(60),
  language: z.string().max(8).optional(),
  allowedFields: z.array(aiFieldDescriptorSchema).min(1).max(50),
  row: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])),
}).strict();
export type ExplainRowRequest = z.infer<typeof explainRowInputSchema>;
