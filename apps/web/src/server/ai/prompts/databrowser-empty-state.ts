import type { z } from 'zod';
import { outputSchema as suggestionsSchema, systemPrompt as suggestionsSystem, userPrompt as suggestionsUser, type FilterSuggestionsInput } from './databrowser-filter-suggestions';

export const outputSchema = suggestionsSchema;
export type EmptyStateSuggestInput = FilterSuggestionsInput;
export type EmptyStateSuggestOutput = z.infer<typeof outputSchema>;

export const systemPrompt = `
${suggestionsSystem}
The current DataBrowser has no results. Suggest alternatives that relax or correct the user's filters.
`.trim();

export function userPrompt(input: EmptyStateSuggestInput): string {
  return suggestionsUser(input);
}
