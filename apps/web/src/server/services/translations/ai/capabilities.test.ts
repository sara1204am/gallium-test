import { describe, expect, it, vi } from 'vitest';

// Stub every per-capability service so `run` exercises the wiring without DB/AI.
vi.mock('./generate.service', () => ({
  GenerateService: vi.fn().mockImplementation(() => ({
    generateOneSync: vi.fn().mockResolvedValue({ translation: 't', confidence: 1, notes: '', model: 'm' }),
  })),
}));
vi.mock('./suggest.service', () => ({
  SuggestService: vi.fn().mockImplementation(() => ({ suggest: vi.fn().mockResolvedValue({ model: 'm' }) })),
}));
vi.mock('./validate.service', () => ({
  ValidateService: vi.fn().mockImplementation(() => ({ validate: vi.fn().mockResolvedValue({ messages: [], model: 'm' }) })),
}));
vi.mock('./suggest-description.service', () => ({
  SuggestDescriptionService: vi.fn().mockImplementation(() => ({ suggest: vi.fn().mockResolvedValue({ description: 'd', model: 'm' }) })),
}));
vi.mock('./suggest-namespace.service', () => ({
  SuggestNamespaceService: vi.fn().mockImplementation(() => ({ suggest: vi.fn().mockResolvedValue({ suggestions: [], model: 'm' }) })),
}));
vi.mock('./explain-key.service', () => ({
  ExplainKeyService: vi.fn().mockImplementation(() => ({
    explain: vi.fn().mockResolvedValue({ probableLocation: '', toneGuidance: '', translationNotes: '', siblings: [], model: 'm' }),
  })),
}));
vi.mock('./check-lengths.service', () => ({
  CheckLengthsService: vi.fn().mockImplementation(() => ({ run: vi.fn().mockResolvedValue({ issues: [], totalAnalyzed: 0 }) })),
}));

import {
  AI_CAPABILITIES,
  AI_CAPABILITY_NAMES,
  AI_KEY_REQUIRED_CAPABILITIES,
} from './capabilities';
import { GenerateService } from './generate.service';
import { ExplainKeyService } from './explain-key.service';
import { CheckLengthsService } from './check-lengths.service';

const ctx = { prisma: {} as never } as never;

describe('capability registry shape', () => {
  it('registers exactly the seven sync capabilities', () => {
    expect(AI_CAPABILITY_NAMES.sort()).toEqual(
      [
        'check-lengths',
        'explain-key',
        'generate-one',
        'suggest',
        'suggest-description',
        'suggest-namespace',
        'validate',
      ].sort(),
    );
    expect(AI_CAPABILITIES.size).toBe(7);
  });

  it('marks every capability except check-lengths as AI-key-required', () => {
    expect([...AI_KEY_REQUIRED_CAPABILITIES].sort()).toEqual(
      ['explain-key', 'generate-one', 'suggest', 'suggest-description', 'suggest-namespace', 'validate'].sort(),
    );
    expect(AI_KEY_REQUIRED_CAPABILITIES.has('check-lengths')).toBe(false);
  });

  it('each entry carries input + output Zod schemas and a run fn', () => {
    for (const [name, cap] of AI_CAPABILITIES) {
      expect(typeof cap.run, name).toBe('function');
      expect(typeof cap.input.safeParse, name).toBe('function');
      expect(typeof cap.output.safeParse, name).toBe('function');
    }
  });
});

describe('input schema validation', () => {
  it('generate-one rejects an unknown field (strict)', () => {
    const cap = AI_CAPABILITIES.get('generate-one')!;
    expect(cap.input.safeParse({ keyId: 'k', targetLang: 'es', extra: 1 }).success).toBe(false);
    expect(cap.input.safeParse({ keyId: 'k', targetLang: 'es' }).success).toBe(true);
  });

  it('explain-key accepts a keyId and rejects an empty body', () => {
    const cap = AI_CAPABILITIES.get('explain-key')!;
    expect(cap.input.safeParse({ keyId: 'k' }).success).toBe(true);
    expect(cap.input.safeParse({}).success).toBe(false);
  });

  it('check-lengths accepts undefined or an empty object', () => {
    const cap = AI_CAPABILITIES.get('check-lengths')!;
    expect(cap.input.safeParse(undefined).success).toBe(true);
    expect(cap.input.safeParse({}).success).toBe(true);
    expect(cap.input.safeParse({ foo: 1 }).success).toBe(false);
  });
});

describe('run wiring', () => {
  it('generate-one delegates keyId/targetLang to GenerateService.generateOneSync', async () => {
    const cap = AI_CAPABILITIES.get('generate-one')!;
    const out = await cap.run(ctx, { keyId: 'k1', targetLang: 'es' });
    expect(GenerateService).toHaveBeenCalledWith(ctx);
    expect(out).toMatchObject({ translation: 't', model: 'm' });
  });

  it('explain-key maps to ExplainKeyService.explain', async () => {
    const cap = AI_CAPABILITIES.get('explain-key')!;
    const out = await cap.run(ctx, { keyId: 'k1' });
    expect(ExplainKeyService).toHaveBeenCalledWith(ctx);
    expect(out).toHaveProperty('siblings');
  });

  it('check-lengths maps to CheckLengthsService.run and validates output', async () => {
    const cap = AI_CAPABILITIES.get('check-lengths')!;
    const out = await cap.run(ctx, undefined);
    expect(CheckLengthsService).toHaveBeenCalledWith(ctx);
    expect(cap.output.safeParse(out).success).toBe(true);
  });
});
