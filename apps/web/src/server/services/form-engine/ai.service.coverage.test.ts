// Form Engine AI service — coverage complement to ai.service.test.ts. Covers the
// surfaces the sibling suite skips: suggestCommonFields, fieldConversation,
// catalogReview, the project/catalog-resolving catalogReviewForId (incl. its two
// NotFoundError gates), and the error-status spend-log path.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as projectRepo from '../../repositories/form-engine/project.repository';
import * as catalogRepo from '../../repositories/form-engine/catalog.repository';

const completeMock = vi.fn();
vi.mock('../../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));
vi.mock('../../repositories/form-engine/project.repository', () => ({ findProject: vi.fn() }));
vi.mock('../../repositories/form-engine/catalog.repository', () => ({ findCatalogById: vi.fn() }));

import {
  suggestCommonFields,
  fieldConversation,
  catalogReview,
  catalogReviewForId,
} from './ai.service';
import { NotFoundError } from '../../http/errors';

const logCreate = vi.fn().mockResolvedValue({});
const ctx = {
  prisma: { ai_prompt_log: { create: logCreate } },
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
  user: { id: 'u-1', email: 'a@x.com', roles: ['admin'], officeIds: ['o-1'] },
} as never;

function mockLlm(obj: unknown) {
  completeMock.mockReset().mockResolvedValue({
    text: JSON.stringify(obj),
    model: 'test-model',
    usage: { inputTokens: 10, outputTokens: 5 },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('suggestCommonFields', () => {
  it('parses the suggestedCommonFields array', async () => {
    mockLlm({ suggestedCommonFields: [] });
    const out = await suggestCommonFields(ctx, { forms: [], languages: ['en'] } as never);
    expect(out.suggestedCommonFields).toEqual([]);
    expect(logCreate).toHaveBeenCalledTimes(1);
  });
});

describe('fieldConversation', () => {
  it('returns the message + patch pair', async () => {
    mockLlm({ message: 'Renamed the field.', patch: { label: 'Full name' } });
    const out = await fieldConversation(ctx, {
      field: { key: 'name', label: 'Name', type: 'text' },
      formFields: [],
      messages: [{ role: 'user', content: 'rename to Full name' }],
      languages: ['en'],
    } as never);
    expect(out.message).toBe('Renamed the field.');
    expect(out.patch).toEqual({ label: 'Full name' });
  });
});

describe('catalogReview', () => {
  it('parses the review recommendation + suggestion arrays', async () => {
    mockLlm({
      editableRecommendation: true,
      editableRationale: 'Looks fine.',
      duplicateSuggestions: [],
      missingSuggestions: [],
    });
    const out = await catalogReview(ctx, {
      catalog: { code: 'c', name: 'Cat', editable: true, options: [{ value: 'a', label: 'A', uid: 'u1' }] },
      languages: ['en'],
    });
    expect(out.editableRecommendation).toBe(true);
    expect(out.duplicateSuggestions).toEqual([]);
  });

  it('logs status=error when the LLM throws', async () => {
    completeMock.mockReset().mockRejectedValue(new Error('boom'));
    await expect(
      catalogReview(ctx, {
        catalog: { code: 'c', name: 'Cat', editable: true, options: [] },
        languages: ['en'],
      }),
    ).rejects.toThrow('boom');
    const logArg = logCreate.mock.calls[0]?.[0] as { data: { status: string } };
    expect(logArg.data.status).toBe('error');
  });
});

describe('catalogReviewForId', () => {
  it('throws NotFoundError when the project is missing', async () => {
    vi.mocked(projectRepo.findProject).mockResolvedValue(null as never);
    await expect(catalogReviewForId(ctx, 'cat-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws NotFoundError when the catalog is missing', async () => {
    vi.mocked(projectRepo.findProject).mockResolvedValue({ id: 'p1', languages: ['en'] } as never);
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue(null as never);
    await expect(catalogReviewForId(ctx, 'cat-x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('projects per-language option labels to the primary language before reviewing', async () => {
    vi.mocked(projectRepo.findProject).mockResolvedValue({ id: 'p1', languages: ['es', 'en'] } as never);
    vi.mocked(catalogRepo.findCatalogById).mockResolvedValue({
      uid: 'colors',
      name: 'Colors',
      editable: false,
      options: [
        { value: 'r', label: { es: 'Rojo', en: 'Red' }, uid: 'u1' },
        { value: 'b', label: 'Blue', uid: 'u2' },
      ],
    } as never);
    mockLlm({
      editableRecommendation: false,
      editableRationale: 'Closed list.',
      duplicateSuggestions: [],
      missingSuggestions: [],
    });
    const out = await catalogReviewForId(ctx, 'cat-1');
    expect(out.editableRecommendation).toBe(false);
    // Spanish (primary) label is used when the prompt is built.
    expect(completeMock.mock.calls[0]?.[0].user).toContain('Rojo');
  });
});
