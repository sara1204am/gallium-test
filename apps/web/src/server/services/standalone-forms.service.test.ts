import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import type { RequestContext } from '../http/context';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

const alertAdd = vi.fn().mockResolvedValue(undefined);
vi.mock('../queues/standalone-alert.queue', () => ({
  standaloneAlertQueue: { add: (...a: unknown[]) => alertAdd(...a) },
}));

const llmComplete = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: llmComplete }) }));

import {
  listStandalones,
  getStandalone,
  listPublishableForms,
  createStandalone,
  createFromDescription,
  addPlacement,
  issueAccessToken,
  getStandaloneByToken,
  submitStandalone,
} from './standalone-forms.service';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../http/errors';

const ROLES = ['admin'];
const VALID_TOKEN = 'a'.repeat(40); // >= 16 chars

function makeCtx(prismaOver: Record<string, unknown> = {}): RequestContext {
  return {
    requestId: 'req',
    ip: '127.0.0.1',
    prisma: { $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})), ...prismaOver },
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
    user: { id: 'u1', officeIds: ['o1'] },
  } as unknown as RequestContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

// ── read surface (form:* read) ───────────────────────────────────────────────
describe('standalone-forms — read surface', () => {
  it('listStandalones throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listStandalones(makeCtx(), ROLES)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listStandalones returns the rows when permitted', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 's1' }]);
    await expect(listStandalones(makeCtx({ form_standalone: { findMany } }), ROLES)).resolves.toEqual([
      { id: 's1' },
    ]);
    expect(acl.enforce).toHaveBeenCalledWith(ROLES, 'form:*', 'read');
  });

  it('getStandalone throws NotFoundError when missing', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    await expect(
      getStandalone(makeCtx({ form_standalone: { findUnique } }), ROLES, 's1'),
    ).rejects.toMatchObject({ constructor: NotFoundError, code: 'standalone_not_found' });
  });

  it('getStandalone returns the row when found', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 's1' });
    await expect(
      getStandalone(makeCtx({ form_standalone: { findUnique } }), ROLES, 's1'),
    ).resolves.toEqual({ id: 's1' });
  });

  it('listPublishableForms throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listPublishableForms(makeCtx(), ROLES)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listPublishableForms delegates to form_definition.findMany', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'f1' }]);
    await expect(
      listPublishableForms(makeCtx({ form_definition: { findMany } }), ROLES),
    ).resolves.toEqual([{ id: 'f1' }]);
  });
});

// ── createStandalone ─────────────────────────────────────────────────────────
describe('standalone-forms — createStandalone', () => {
  const input = {
    formDefinitionId: 'f1',
    activationKind: 'always',
    activationValue: {},
    portalVisible: false,
    anonymousAllowed: false,
  } as never;

  it('throws ForbiddenError when update is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createStandalone(makeCtx(), ROLES, input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the bound form is inactive/soft-deleted/missing', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 'f1', status: 'draft', softDelete: false });
    await expect(
      createStandalone(makeCtx({ form_definition: { findUnique } }), ROLES, input),
    ).rejects.toMatchObject({ constructor: NotFoundError, code: 'form_not_found' });
  });

  it('creates the standalone, defaulting name/description from the form', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ id: 'f1', name: 'Intake', description: 'desc', status: 'active', softDelete: false });
    const create = vi.fn().mockResolvedValue({ id: 's1' });
    const ctx = makeCtx({ form_definition: { findUnique }, form_standalone: { create } });
    await expect(createStandalone(ctx, ROLES, input)).resolves.toEqual({ standalone: { id: 's1' } });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ formDefinitionId: 'f1', name: 'Intake', createdBy: 'u1' }),
      }),
    );
  });
});

// ── createFromDescription (AI) ───────────────────────────────────────────────
describe('standalone-forms — createFromDescription', () => {
  const input = {
    description: 'a contact form',
    portalVisible: false,
    anonymousAllowed: false,
  } as never;

  const aiSpec = JSON.stringify({
    slug: 'contact',
    name: 'Contact',
    description: 'Contact us',
    fields: [{ name: 'email', type: 'text', label: 'Email' }],
    suggestedAlertRole: 'support',
  });

  function aiCtx(extra: Record<string, unknown> = {}) {
    return makeCtx({
      ai_prompt_log: { create: vi.fn().mockResolvedValue({}) },
      form_definition: { findUnique: vi.fn().mockResolvedValue(null) }, // uniqueSlug: no collision
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) =>
        fn({
          form_definition: { create: vi.fn().mockResolvedValue({ id: 'fd-1' }) },
          form_standalone: { create: vi.fn().mockResolvedValue({ id: 's1' }) },
        }),
      ),
      ...extra,
    });
  }

  it('throws ForbiddenError when update is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createFromDescription(makeCtx(), ROLES, input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError on an empty AI response', async () => {
    llmComplete.mockResolvedValue({ text: '   ', model: 'm', usage: {} });
    await expect(createFromDescription(aiCtx(), ROLES, input)).rejects.toMatchObject({
      constructor: ValidationError,
      details: 'ai_empty_response',
    });
  });

  it('throws ValidationError on non-JSON AI output', async () => {
    llmComplete.mockResolvedValue({ text: 'not json at all', model: 'm', usage: {} });
    await expect(createFromDescription(aiCtx(), ROLES, input)).rejects.toMatchObject({
      details: 'ai_invalid_response',
    });
  });

  it('creates form_definition + standalone and returns the suggested alert role', async () => {
    llmComplete.mockResolvedValue({
      text: '```json\n' + aiSpec + '\n```', // fenced — stripFence must handle it
      model: 'claude',
      usage: { inputTokens: 5, outputTokens: 10 },
    });
    await expect(createFromDescription(aiCtx(), ROLES, input)).resolves.toEqual({
      standalone: { id: 's1' },
      formDefinitionId: 'fd-1',
      suggestedAlertRole: 'support',
    });
  });

  it('logs the prompt then rethrows when the LLM call fails', async () => {
    const promptCreate = vi.fn().mockResolvedValue({});
    llmComplete.mockRejectedValue(new Error('llm timeout'));
    await expect(
      createFromDescription(aiCtx({ ai_prompt_log: { create: promptCreate } }), ROLES, input),
    ).rejects.toThrow('llm timeout');
    expect(promptCreate).toHaveBeenCalled(); // finally block still logged
  });
});

// ── addPlacement ─────────────────────────────────────────────────────────────
describe('standalone-forms — addPlacement', () => {
  const input = { kind: 'inline', target: 'home', config: {} } as never;

  it('throws ForbiddenError when update is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(addPlacement(makeCtx(), ROLES, 's1', input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the standalone is missing', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    await expect(
      addPlacement(makeCtx({ form_standalone: { findUnique } }), ROLES, 's1', input),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates the placement when the standalone exists', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 's1' });
    const create = vi.fn().mockResolvedValue({ id: 'p1' });
    await expect(
      addPlacement(
        makeCtx({ form_standalone: { findUnique }, form_placement: { create } }),
        ROLES,
        's1',
        input,
      ),
    ).resolves.toEqual({ id: 'p1' });
  });
});

// ── issueAccessToken ─────────────────────────────────────────────────────────
describe('standalone-forms — issueAccessToken', () => {
  const input = { expiresInMinutes: 60 } as never;

  it('throws NotFoundError when the standalone is missing', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    await expect(
      issueAccessToken(makeCtx({ form_standalone: { findUnique } }), ROLES, 's1', input),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when the standalone is inactive', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 's1', status: 'inactive' });
    await expect(
      issueAccessToken(makeCtx({ form_standalone: { findUnique } }), ROLES, 's1', input),
    ).rejects.toMatchObject({ constructor: ConflictError, code: 'standalone_inactive' });
  });

  it('mints a token, stores only its hash, and returns the plain token + url once', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: 's1', status: 'active' });
    const create = vi.fn().mockResolvedValue({ id: 't1', expiresAt: new Date(), recipient: null });
    const result = await issueAccessToken(
      makeCtx({ form_standalone: { findUnique }, form_access_token: { create } }),
      ROLES,
      's1',
      input,
    );
    expect(result.token).toEqual(expect.any(String));
    expect(result.url).toBe(`/f/${result.token}`);
    const stored = (create.mock.calls[0]?.[0] as { data: { tokenHash: string } }).data;
    expect(stored.tokenHash).not.toBe(result.token); // only the hash is persisted
  });
});

// ── getStandaloneByToken (public) ────────────────────────────────────────────
describe('standalone-forms — getStandaloneByToken', () => {
  it('rejects a short/empty token', async () => {
    await expect(getStandaloneByToken(makeCtx(), 'short')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects an unknown token', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    await expect(
      getStandaloneByToken(makeCtx({ form_access_token: { findUnique } }), VALID_TOKEN),
    ).rejects.toMatchObject({ constructor: UnauthorizedError, code: 'invalid_token' });
  });

  it('rejects an already-consumed token', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ consumedAt: new Date(), expiresAt: new Date(Date.now() + 1e6), standalone: { status: 'active' } });
    await expect(
      getStandaloneByToken(makeCtx({ form_access_token: { findUnique } }), VALID_TOKEN),
    ).rejects.toMatchObject({ constructor: ConflictError, code: 'token_consumed' });
  });

  it('rejects an expired token', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ consumedAt: null, expiresAt: new Date(Date.now() - 1000), standalone: { status: 'active' } });
    await expect(
      getStandaloneByToken(makeCtx({ form_access_token: { findUnique } }), VALID_TOKEN),
    ).rejects.toMatchObject({ constructor: UnauthorizedError, code: 'token_expired' });
  });

  it('rejects when the parent standalone is inactive', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValue({ consumedAt: null, expiresAt: new Date(Date.now() + 1e6), standalone: { status: 'inactive' } });
    await expect(
      getStandaloneByToken(makeCtx({ form_access_token: { findUnique } }), VALID_TOKEN),
    ).rejects.toMatchObject({ constructor: ConflictError, code: 'standalone_inactive' });
  });

  it('returns the form definition + standalone meta on a valid token', async () => {
    const expiresAt = new Date(Date.now() + 1e6);
    const findUnique = vi.fn().mockResolvedValue({
      consumedAt: null,
      expiresAt,
      standalone: {
        id: 's1',
        name: 'Contact',
        description: 'desc',
        status: 'active',
        formDefinition: { id: 'fd1', slug: 'contact' },
      },
    });
    await expect(
      getStandaloneByToken(makeCtx({ form_access_token: { findUnique } }), VALID_TOKEN),
    ).resolves.toEqual({
      formDefinition: { id: 'fd1', slug: 'contact' },
      standalone: { id: 's1', name: 'Contact', description: 'desc' },
      expiresAt,
    });
  });
});

// ── submitStandalone (public, transactional single-use) ──────────────────────
describe('standalone-forms — submitStandalone', () => {
  const input = { values: { email: 'a@a.com' } } as never;

  /** Build a ctx whose $transaction runs the body against a tx with the given token row. */
  function txCtx(
    tok: unknown,
    responseCreate = vi.fn().mockResolvedValue({ id: 'resp-1', submittedAt: new Date() }),
  ) {
    const update = vi.fn().mockResolvedValue({});
    const tx = {
      form_access_token: { findUnique: vi.fn().mockResolvedValue(tok), update },
      form_response: { create: responseCreate },
    };
    const ctx = makeCtx({ $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) });
    return { ctx, tx };
  }

  it('rejects a short token before opening a transaction', async () => {
    await expect(submitStandalone(makeCtx(), 'short', input, null)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('rejects an unknown token', async () => {
    const { ctx } = txCtx(null);
    await expect(submitStandalone(ctx, VALID_TOKEN, input, null)).rejects.toMatchObject({
      code: 'invalid_token',
    });
  });

  it('rejects a consumed token', async () => {
    const { ctx } = txCtx({
      consumedAt: new Date(),
      expiresAt: new Date(Date.now() + 1e6),
      standalone: { status: 'active', anonymousAllowed: true },
    });
    await expect(submitStandalone(ctx, VALID_TOKEN, input, null)).rejects.toBeInstanceOf(ConflictError);
  });

  it('rejects an expired token', async () => {
    const { ctx } = txCtx({
      consumedAt: null,
      expiresAt: new Date(Date.now() - 1),
      standalone: { status: 'active', anonymousAllowed: true },
    });
    await expect(submitStandalone(ctx, VALID_TOKEN, input, null)).rejects.toMatchObject({
      code: 'token_expired',
    });
  });

  it('rejects when the standalone is inactive', async () => {
    const { ctx } = txCtx({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 1e6),
      standalone: { status: 'inactive', anonymousAllowed: true },
    });
    await expect(submitStandalone(ctx, VALID_TOKEN, input, null)).rejects.toBeInstanceOf(ConflictError);
  });

  it('rejects when anonymous submission is not allowed', async () => {
    const { ctx } = txCtx({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 1e6),
      standalone: { status: 'active', anonymousAllowed: false },
    });
    await expect(submitStandalone(ctx, VALID_TOKEN, input, null)).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'anonymous_not_allowed',
    });
  });

  it('consumes the token, creates the response, and enqueues the alert', async () => {
    const { ctx, tx } = txCtx({
      consumedAt: null,
      expiresAt: new Date(Date.now() + 1e6),
      standalone: { id: 's1', formDefinitionId: 'fd1', status: 'active', anonymousAllowed: true },
    });
    await expect(submitStandalone(ctx, VALID_TOKEN, input, '1.2.3.4')).resolves.toEqual({
      responseId: 'resp-1',
    });
    // token consumed (single-use) with the caller IP recorded
    expect(tx.form_access_token.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ipAddress: '1.2.3.4' }) }),
    );
    expect(alertAdd).toHaveBeenCalledWith(
      'route-and-alert',
      expect.objectContaining({ responseId: 'resp-1', formStandaloneId: 's1' }),
    );
  });
});
