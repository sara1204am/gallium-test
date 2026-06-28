import { describe, expect, it } from 'vitest';
import {
  consentAudienceSchema,
  subjectTypeSchema,
  consentListQuerySchema,
  consentCreateSchema,
  consentActivateSchema,
  translationUpsertSchema,
  acceptanceCreateSchema,
  acceptanceListQuerySchema,
  aiDraftSchema,
  aiImproveSchema,
  aiAuditSchema,
  aiTranslateSchema,
} from './consent';

const UUID = '11111111-1111-1111-1111-111111111111';

// ─── enums ─────────────────────────────────────────────────────────────────────

describe('consentAudienceSchema', () => {
  it('accepts staff / subject', () => {
    expect(consentAudienceSchema.parse('staff')).toBe('staff');
    expect(consentAudienceSchema.parse('subject')).toBe('subject');
  });
  it('rejects unknown audiences', () => {
    expect(consentAudienceSchema.safeParse('admin').success).toBe(false);
  });
});

describe('subjectTypeSchema', () => {
  it('accepts user / beneficiary', () => {
    expect(subjectTypeSchema.parse('user')).toBe('user');
    expect(subjectTypeSchema.parse('beneficiary')).toBe('beneficiary');
  });
  it('rejects unknown subject types', () => {
    expect(subjectTypeSchema.safeParse('staff').success).toBe(false);
  });
});

// ─── consentListQuerySchema ──────────────────────────────────────────────────────

describe('consentListQuerySchema', () => {
  it('defaults limit to 50 and leaves audience optional', () => {
    const parsed = consentListQuerySchema.parse({});
    expect(parsed.limit).toBe(50);
    expect(parsed.audience).toBeUndefined();
  });

  it('coerces a string limit to a number', () => {
    expect(consentListQuerySchema.parse({ limit: '25' }).limit).toBe(25);
  });

  it('rejects a limit above 100', () => {
    expect(consentListQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
  });

  it('rejects a non-integer limit', () => {
    expect(consentListQuerySchema.safeParse({ limit: 1.5 }).success).toBe(false);
  });
});

// ─── consentCreateSchema ─────────────────────────────────────────────────────────

describe('consentCreateSchema', () => {
  it('accepts a minimal valid payload', () => {
    const parsed = consentCreateSchema.parse({ versionId: 'v1', audience: 'staff' });
    expect(parsed.versionId).toBe('v1');
  });

  it('accepts a nullable datetime expiresAt', () => {
    expect(
      consentCreateSchema.parse({
        versionId: 'v1',
        audience: 'subject',
        expiresAt: '2026-01-01T00:00:00Z',
      }).expiresAt,
    ).toBe('2026-01-01T00:00:00Z');
    expect(consentCreateSchema.parse({ versionId: 'v1', audience: 'staff', expiresAt: null }).expiresAt).toBeNull();
  });

  it('rejects an empty versionId', () => {
    expect(consentCreateSchema.safeParse({ versionId: '', audience: 'staff' }).success).toBe(false);
  });

  it('rejects a non-datetime expiresAt', () => {
    expect(
      consentCreateSchema.safeParse({ versionId: 'v1', audience: 'staff', expiresAt: 'soon' }).success,
    ).toBe(false);
  });

  it('rejects unknown keys (strict)', () => {
    expect(
      consentCreateSchema.safeParse({ versionId: 'v1', audience: 'staff', extra: 1 }).success,
    ).toBe(false);
  });
});

// ─── consentActivateSchema ───────────────────────────────────────────────────────

describe('consentActivateSchema', () => {
  it('accepts a boolean isActive', () => {
    expect(consentActivateSchema.parse({ isActive: true }).isActive).toBe(true);
  });
  it('rejects a non-boolean isActive', () => {
    expect(consentActivateSchema.safeParse({ isActive: 'yes' }).success).toBe(false);
  });
  it('rejects unknown keys (strict)', () => {
    expect(consentActivateSchema.safeParse({ isActive: true, x: 1 }).success).toBe(false);
  });
});

// ─── translationUpsertSchema ─────────────────────────────────────────────────────

describe('translationUpsertSchema', () => {
  it('defaults defaultLang to false', () => {
    const parsed = translationUpsertSchema.parse({ lang: 'en', title: 'T', content: 'C' });
    expect(parsed.defaultLang).toBe(false);
  });

  it('rejects a too-short lang code', () => {
    expect(translationUpsertSchema.safeParse({ lang: 'e', title: 'T', content: 'C' }).success).toBe(false);
  });

  it('rejects an empty title / content', () => {
    expect(translationUpsertSchema.safeParse({ lang: 'en', title: '', content: 'C' }).success).toBe(false);
    expect(translationUpsertSchema.safeParse({ lang: 'en', title: 'T', content: '' }).success).toBe(false);
  });
});

// ─── acceptanceCreateSchema ──────────────────────────────────────────────────────

describe('acceptanceCreateSchema', () => {
  it('accepts uuid subjectId + translationId', () => {
    const parsed = acceptanceCreateSchema.parse({
      subjectType: 'user',
      subjectId: UUID,
      translationId: UUID,
    });
    expect(parsed.subjectId).toBe(UUID);
  });

  it('rejects a non-uuid subjectId', () => {
    expect(
      acceptanceCreateSchema.safeParse({ subjectType: 'user', subjectId: 'x', translationId: UUID }).success,
    ).toBe(false);
  });
});

// ─── acceptanceListQuerySchema ───────────────────────────────────────────────────

describe('acceptanceListQuerySchema', () => {
  it('defaults limit to 50', () => {
    expect(acceptanceListQuerySchema.parse({}).limit).toBe(50);
  });

  it('rejects a non-datetime dateFrom', () => {
    expect(acceptanceListQuerySchema.safeParse({ dateFrom: '2026' }).success).toBe(false);
  });

  it('accepts datetime range + search', () => {
    const parsed = acceptanceListQuerySchema.parse({
      dateFrom: '2026-01-01T00:00:00Z',
      dateTo: '2026-02-01T00:00:00Z',
      search: 'ana',
    });
    expect(parsed.search).toBe('ana');
  });
});

// ─── AI schemas ──────────────────────────────────────────────────────────────────

describe('aiDraftSchema', () => {
  it('rejects a prompt shorter than 10 chars', () => {
    expect(aiDraftSchema.safeParse({ prompt: 'short', lang: 'en' }).success).toBe(false);
  });
  it('accepts a valid prompt + lang', () => {
    expect(aiDraftSchema.parse({ prompt: 'a long enough prompt', lang: 'en' }).lang).toBe('en');
  });
  it('rejects a prompt longer than 2000 chars', () => {
    expect(aiDraftSchema.safeParse({ prompt: 'x'.repeat(2001), lang: 'en' }).success).toBe(false);
  });
});

describe('aiImproveSchema', () => {
  it('rejects content shorter than 10 chars', () => {
    expect(aiImproveSchema.safeParse({ content: 'short', lang: 'en' }).success).toBe(false);
  });
  it('accepts valid content + lang', () => {
    expect(aiImproveSchema.parse({ content: 'enough content here', lang: 'en' }).content).toBeDefined();
  });
});

describe('aiAuditSchema', () => {
  it('accepts content ≥ 10 chars with no lang', () => {
    expect(aiAuditSchema.parse({ content: 'enough content' }).content).toBeDefined();
  });
  it('rejects unknown keys (strict)', () => {
    expect(aiAuditSchema.safeParse({ content: 'enough content', lang: 'en' }).success).toBe(false);
  });
});

describe('aiTranslateSchema', () => {
  it('accepts content + source/target langs', () => {
    const parsed = aiTranslateSchema.parse({ content: 'x', sourceLang: 'en', targetLang: 'es' });
    expect(parsed).toMatchObject({ sourceLang: 'en', targetLang: 'es' });
  });
  it('rejects an empty content', () => {
    expect(aiTranslateSchema.safeParse({ content: '', sourceLang: 'en', targetLang: 'es' }).success).toBe(false);
  });
  it('rejects a too-short targetLang', () => {
    expect(aiTranslateSchema.safeParse({ content: 'x', sourceLang: 'en', targetLang: 'e' }).success).toBe(false);
  });
});
