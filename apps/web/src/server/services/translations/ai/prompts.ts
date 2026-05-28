/**
 * Translation Manager — prompt builders. Each function returns
 * `{ system, user }` strings. Every translation-generating prompt instructs
 * the model to reply with strict JSON.
 *
 * `appContext` is injected from `translation_module_settings.appContext` so
 * the model knows the project domain (e.g. "Humanitarian aid CRM for NGOs").
 */
import 'server-only';

const COMMON_JSON_RULES = [
  'Reply ONLY with a single JSON object. No prose before or after.',
  'Do not wrap the JSON in markdown fences.',
  'All string values use double quotes; escape inner double quotes.',
].join(' ');

function appContextBlock(appContext: string): string {
  if (!appContext.trim()) return '';
  return `\n\nProject context:\n${appContext.trim()}`;
}

export interface TranslatePromptInput {
  keyPath: string;
  description?: string | null;
  sourceValue: string;
  sourceLang: string;
  targetLang: string;
  appContext: string;
  /**
   * Optional approved-terminology list. Mandatory entries MUST be honoured
   * verbatim; non-mandatory entries are strong recommendations.
   */
  glossary?: Array<{ term: string; translation: string; isMandatory?: boolean }>;
}

function glossaryBlock(
  glossary?: Array<{ term: string; translation: string; isMandatory?: boolean }>,
): string {
  if (!glossary || glossary.length === 0) return '';
  const mandatory = glossary.filter((g) => g.isMandatory);
  const optional = glossary.filter((g) => !g.isMandatory);
  const lines: string[] = ['\n\nApproved glossary:'];
  if (mandatory.length > 0) {
    lines.push('MANDATORY (use these exact translations):');
    for (const g of mandatory) lines.push(`- "${g.term}" → "${g.translation}"`);
  }
  if (optional.length > 0) {
    lines.push('RECOMMENDED (prefer these unless context disagrees):');
    for (const g of optional) lines.push(`- "${g.term}" → "${g.translation}"`);
  }
  return lines.join('\n');
}

export function translatePrompt(input: TranslatePromptInput): { system: string; user: string } {
  const glossary = glossaryBlock(input.glossary);
  return {
    system: [
      'You are an expert UI translator for web applications.',
      'Translate the source value into the target language while preserving:',
      '- placeholders such as {name}, {count}, {date} (do NOT translate the inside).',
      '- HTML tags, markdown formatting, and punctuation rhythm.',
      '- the tone implied by the keyPath (button, label, error, etc.).',
      'Keep length close to the source unless the language requires expansion.',
      COMMON_JSON_RULES,
      'Schema: { "translation": string, "confidence": number /* 0-1 */, "notes": string }',
      appContextBlock(input.appContext),
      glossary,
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `source language: ${input.sourceLang}`,
      `target language: ${input.targetLang}`,
      `source value: ${input.sourceValue}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export interface SuggestionsPromptInput extends TranslatePromptInput {}

export function suggestionsPrompt(input: SuggestionsPromptInput): { system: string; user: string } {
  return {
    system: [
      'You are an expert UI translator. Produce THREE alternative translations of',
      'the source value in three different tones: formal, neutral, colloquial.',
      'Preserve placeholders and HTML/markdown formatting exactly.',
      COMMON_JSON_RULES,
      'Schema: { "formal": { "translation": string, "confidence": number, "notes": string },',
      '          "neutral": { "translation": string, "confidence": number, "notes": string },',
      '          "colloquial": { "translation": string, "confidence": number, "notes": string } }',
      appContextBlock(input.appContext),
      glossaryBlock(input.glossary),
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `source language: ${input.sourceLang}`,
      `target language: ${input.targetLang}`,
      `source value: ${input.sourceValue}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export interface ValidatePromptInput {
  keyPath: string;
  description?: string | null;
  values: Record<string, string>;
  appContext: string;
}

export function validatePrompt(input: ValidatePromptInput): { system: string; user: string } {
  return {
    system: [
      'You audit a single translation key across multiple languages. Identify:',
      '- semantic divergence (one language says something different),',
      '- inconsistent placeholders,',
      '- tone outliers,',
      '- glaring grammar errors.',
      'Return a list of issues. Each issue has severity error|warn|info, message,',
      'optional lang code, and optional suggestion.',
      COMMON_JSON_RULES,
      'Schema: { "messages": [{ "severity": "error"|"warn"|"info", "message": string, "lang"?: string, "suggestion"?: string }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `values:\n${Object.entries(input.values)
        .map(([lang, v]) => `  [${lang}] ${v}`)
        .join('\n')}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export interface DetectSharedPromptInput {
  appContext: string;
  /** Array of { keyPath, value } in the base language to compare. */
  valuesBatch: Array<{ keyPath: string; value: string }>;
}

export function detectSharedPrompt(input: DetectSharedPromptInput): { system: string; user: string } {
  return {
    system: [
      'You group translation keys whose source values are duplicates or',
      'semantically equivalent. Two groups must be returned:',
      '- "nearIdentical" — identical or whitespace/punctuation-only differences.',
      '- "semantic" — different wording, same meaning (e.g. "Save" vs "Save changes").',
      'Only group entries when the meaning is the same. Skip singletons.',
      COMMON_JSON_RULES,
      'Schema: { "nearIdentical": [{ "value": string, "keyPaths": string[], "confidence": number }], "semantic": [{ "representative": string, "keyPaths": string[], "confidence": number }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: `Analyze these ${input.valuesBatch.length} entries:\n${input.valuesBatch
      .map((v) => `  ${v.keyPath} = ${JSON.stringify(v.value)}`)
      .join('\n')}`,
  };
}

export interface MergeSuggestPromptInput {
  appContext: string;
  incoming: Array<{ keyPath: string; value: string }>;
  existing: Array<{ keyPath: string; value: string }>;
}

export function mergeSuggestPrompt(input: MergeSuggestPromptInput): { system: string; user: string } {
  return {
    system: [
      'You compare incoming-import keys with existing keys to find likely',
      'duplicates (same meaning under a different keyPath). Return pairs ranked',
      'by confidence. Skip exact-match keyPaths (those are not duplicates).',
      COMMON_JSON_RULES,
      'Schema: { "pairs": [{ "incoming": string, "existing": string, "confidence": number, "rationale": string }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `Incoming (${input.incoming.length}):\n${input.incoming
        .map((v) => `  ${v.keyPath} = ${JSON.stringify(v.value)}`)
        .join('\n')}`,
      `Existing (${input.existing.length}):\n${input.existing
        .map((v) => `  ${v.keyPath} = ${JSON.stringify(v.value)}`)
        .join('\n')}`,
    ].join('\n\n'),
  };
}

export interface PlaceholderDetectionPromptInput {
  appContext: string;
  keyPath: string;
  description?: string | null;
  value: string;
}

export function placeholderDetectionPrompt(
  input: PlaceholderDetectionPromptInput,
): { system: string; user: string } {
  return {
    system: [
      'You inspect a translation string and decide whether it SHOULD contain',
      'a placeholder (e.g. {name}, {count}). For example "Hello John" probably',
      'should be "Hello {name}". If yes, suggest the substitution.',
      COMMON_JSON_RULES,
      'Schema: { "shouldHavePlaceholder": boolean, "suggested"?: string, "reasoning": string }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `value: ${input.value}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export interface LengthCheckPromptInput {
  appContext: string;
  keyPath: string;
  value: string;
}

export function lengthCheckPrompt(input: LengthCheckPromptInput): { system: string; user: string } {
  return {
    system: [
      'You infer the UI element type for a translation key from the keyPath',
      'and source value. Choose one of: button, label, tab, heading, body.',
      'Then return a `maxRatio` indicating the acceptable length ratio of',
      'translations vs source (e.g. 1.3 for buttons, 1.7 for body).',
      COMMON_JSON_RULES,
      'Schema: { "inferredUiType": "button"|"label"|"tab"|"heading"|"body", "maxRatio": number }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: `keyPath: ${input.keyPath}\nvalue: ${input.value}`,
  };
}

export interface GlossaryCheckPromptInput {
  appContext: string;
  value: string;
  lang: string;
  glossaryEntries: Array<{ term: string; translation: string; isMandatory: boolean }>;
}

export function glossaryCheckPrompt(input: GlossaryCheckPromptInput): { system: string; user: string } {
  return {
    system: [
      'You verify whether a translated value uses the mandated glossary terms.',
      'List entries that appear in the value but use a different wording than',
      'the glossary mandates. Skip optional-only glossary entries.',
      COMMON_JSON_RULES,
      'Schema: { "deviations": [{ "term": string, "expected": string, "found": string, "severity": "error"|"warn" }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `lang: ${input.lang}`,
      `value: ${input.value}`,
      `glossary:\n${input.glossaryEntries
        .map((g) => `  - "${g.term}" → "${g.translation}" (${g.isMandatory ? 'mandatory' : 'optional'})`)
        .join('\n')}`,
    ].join('\n'),
  };
}

export interface TonePromptInput {
  appContext: string;
  lang: string;
  sampleValues: Array<{ keyPath: string; value: string }>;
}

export function tonePrompt(input: TonePromptInput): { system: string; user: string } {
  return {
    system: [
      'You analyze the predominant tone of a translation corpus (formal /',
      'neutral / informal) and flag outliers that drift from the dominant tone.',
      COMMON_JSON_RULES,
      'Schema: { "predominantTone": "formal"|"neutral"|"informal", "outliers": [{ "keyPath": string, "detectedTone": string, "suggestion": string }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: `lang: ${input.lang}\n\n${input.sampleValues
      .map((v) => `${v.keyPath}: ${v.value}`)
      .join('\n')}`,
  };
}

export interface DescriptionSuggestionPromptInput {
  appContext: string;
  keyPath: string;
  value: string;
}

export function descriptionSuggestionPrompt(
  input: DescriptionSuggestionPromptInput,
): { system: string; user: string } {
  return {
    system: [
      'You write a SHORT (≤120 chars) developer-facing description for a',
      'translation key that explains where it is shown and what it means.',
      COMMON_JSON_RULES,
      'Schema: { "description": string }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: `keyPath: ${input.keyPath}\nvalue: ${input.value}`,
  };
}

export interface NamespaceSuggestionPromptInput {
  appContext: string;
  keyPath: string;
  value: string;
  existingNamespaces: string[];
}

export function namespaceSuggestionPrompt(
  input: NamespaceSuggestionPromptInput,
): { system: string; user: string } {
  return {
    system: [
      'You suggest the best namespace for a translation key. Prefer reusing an',
      'existing namespace from the list when it fits. Return the top 3 ranked.',
      COMMON_JSON_RULES,
      'Schema: { "suggestions": [{ "namespace": string, "confidence": number, "reasoning": string }] }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      `value: ${input.value}`,
      `existing namespaces: ${input.existingNamespaces.join(', ') || '(none yet)'}`,
    ].join('\n'),
  };
}

export interface ExplainKeyPromptInput {
  appContext: string;
  keyPath: string;
  description?: string | null;
  value: string;
  siblings?: Array<{ keyPath: string; value: string }>;
}

export function explainKeyPrompt(input: ExplainKeyPromptInput): { system: string; user: string } {
  return {
    system: [
      'You help a translator understand where a key is used in the app. Return:',
      '- probableLocation (e.g. "Inside the navigation sidebar at the top"),',
      '- toneGuidance (e.g. "Use a formal imperative; the action is destructive"),',
      '- translationNotes (special chars, length constraints, gender, etc.).',
      COMMON_JSON_RULES,
      'Schema: { "probableLocation": string, "toneGuidance": string, "translationNotes": string }',
      appContextBlock(input.appContext),
    ].join('\n'),
    user: [
      `keyPath: ${input.keyPath}`,
      input.description ? `description: ${input.description}` : '',
      `value: ${input.value}`,
      input.siblings && input.siblings.length > 0
        ? `siblings:\n${input.siblings.map((s) => `  ${s.keyPath} = ${s.value}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
