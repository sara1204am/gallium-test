import { describe, it, expect } from 'vitest';
import {
  translatePrompt,
  suggestionsPrompt,
  validatePrompt,
  explainKeyPrompt,
  namespaceSuggestionPrompt,
} from '../prompts';

const BASE_INPUT = {
  keyPath: 'app.greeting',
  sourceValue: 'Hello, {{name}}!',
  sourceLang: 'en',
  targetLang: 'es',
  appContext: '',
};

describe('prompts', () => {
  it('translatePrompt returns system and user strings', () => {
    const result = translatePrompt(BASE_INPUT);
    expect(result).toHaveProperty('system');
    expect(result).toHaveProperty('user');
    expect(result.system).toContain('You are an expert UI translator');
    expect(result.user).toContain('keyPath: app.greeting');
    expect(result.user).toContain('Hello, {{name}}!');
    expect(result.user).toContain('source language: en');
    expect(result.user).toContain('target language: es');
  });

  it('translatePrompt includes appContext when provided', () => {
    const result = translatePrompt({ ...BASE_INPUT, appContext: 'NGO aid platform' });
    expect(result.system).toContain('Project context:');
    expect(result.system).toContain('NGO aid platform');
  });

  it('translatePrompt includes glossary entries', () => {
    const result = translatePrompt({
      ...BASE_INPUT,
      glossary: [
        { term: 'beneficiary', translation: 'beneficiario', isMandatory: true },
      ],
    });
    expect(result.system).toContain('MANDATORY');
    expect(result.system).toContain('"beneficiary" → "beneficiario"');
  });

  it('translatePrompt handles optional glossary entries', () => {
    const result = translatePrompt({
      ...BASE_INPUT,
      glossary: [
        { term: 'office', translation: 'oficina', isMandatory: false },
      ],
    });
    expect(result.system).toContain('RECOMMENDED');
    expect(result.system).not.toContain('MANDATORY');
  });

  it('suggestionsPrompt returns three-tone schema', () => {
    const result = suggestionsPrompt(BASE_INPUT);
    expect(result.system).toContain('formal');
    expect(result.system).toContain('neutral');
    expect(result.system).toContain('colloquial');
    expect(result.system).toContain('confidence');
  });

  it('validatePrompt returns cross-language check instructions', () => {
    const result = validatePrompt({
      appContext: '',
      keyPath: 'app.greeting',
      values: { en: 'Hello!', es: '¡Hola!', fr: 'Bonjour!' },
    });
    expect(result.system).toContain('audit');
    expect(result.user).toContain('app.greeting');
  });

  it('explainKeyPrompt returns key description instructions', () => {
    const result = explainKeyPrompt({
      appContext: '',
      keyPath: 'app.greeting',
      value: 'Hello!',
    });
    expect(result).toHaveProperty('system');
    expect(result).toHaveProperty('user');
  });

  it('namespaceSuggestionPrompt returns namespace suggestions', () => {
    const result = namespaceSuggestionPrompt({
      appContext: '',
      keyPath: 'app.greeting',
      value: 'Hello!',
      existingNamespaces: ['app', 'home'],
    });
    expect(result).toHaveProperty('system');
    expect(result).toHaveProperty('user');
  });
});
