import { describe, expect, it } from 'vitest';
import {
  OpOutcomeV2Schema,
  PushV2RequestSchema,
  SyncEntityTypeV2Schema,
  SyncOpV2Schema,
} from './sync';

function validOp(overrides: Record<string, unknown> = {}) {
  return {
    opId: 'op-12345678',
    entityType: 'beneficiary',
    entityId: 'ben-1',
    kind: 'create',
    fields: { firstName: 'Ana' },
    baseVersion: null,
    authoredAt: 1_700_000_000_000,
    deviceId: 'device-1',
    ...overrides,
  };
}

function validRequest(overrides: Record<string, unknown> = {}) {
  return {
    ops: [validOp()],
    deviceMeta: {
      deviceId: 'device-1',
      userAgent: 'vitest',
    },
    ...overrides,
  };
}

describe('SyncOpV2Schema', () => {
  it('parses a valid op', () => {
    expect(SyncOpV2Schema.safeParse(validOp()).success).toBe(true);
  });

  it('rejects unknown keys (.strict)', () => {
    const res = SyncOpV2Schema.safeParse(validOp({ extra: 1 }));
    expect(res.success).toBe(false);
  });

  it('rejects more than 200 fields with the custom message', () => {
    const fields: Record<string, number> = {};
    for (let i = 0; i < 201; i++) fields[`f${i}`] = i;
    const res = SyncOpV2Schema.safeParse(validOp({ fields }));
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.some((i) => i.message === 'max 200 fields per op')).toBe(true);
    }
  });
});

describe('SyncEntityTypeV2Schema', () => {
  it('rejects an unknown entityType with invalid_enum_value', () => {
    const res = SyncEntityTypeV2Schema.safeParse('not_a_real_entity');
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0]?.code).toBe('invalid_enum_value');
    }
  });
});

describe('PushV2RequestSchema', () => {
  it('parses a valid payload and defaults dryRun to false', () => {
    const res = PushV2RequestSchema.safeParse(validRequest());
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.dryRun).toBe(false);
    }
  });

  it('fails with a min(1) error when ops is empty', () => {
    const res = PushV2RequestSchema.safeParse(validRequest({ ops: [] }));
    expect(res.success).toBe(false);
    if (!res.success) {
      const opsIssue = res.error.issues.find((i) => i.path[0] === 'ops');
      expect(opsIssue?.code).toBe('too_small');
    }
  });

  it('fails when an op has an unknown entityType (invalid_enum_value)', () => {
    const res = PushV2RequestSchema.safeParse(
      validRequest({ ops: [validOp({ entityType: 'banana' })] }),
    );
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.some((i) => i.code === 'invalid_enum_value')).toBe(true);
    }
  });

  it('fails when an op has more than 200 fields', () => {
    const fields: Record<string, number> = {};
    for (let i = 0; i < 201; i++) fields[`f${i}`] = i;
    const res = PushV2RequestSchema.safeParse(validRequest({ ops: [validOp({ fields })] }));
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.some((i) => i.message === 'max 200 fields per op')).toBe(true);
    }
  });
});

describe('OpOutcomeV2Schema', () => {
  it('discriminates on result=applied', () => {
    const res = OpOutcomeV2Schema.safeParse({
      opId: 'op-1',
      result: 'applied',
      version: 1,
      entityId: 'ben-1',
    });
    expect(res.success).toBe(true);
  });

  it('parses a dropped outcome with reason=parent_not_found', () => {
    const res = OpOutcomeV2Schema.safeParse({
      opId: 'op-1',
      result: 'dropped',
      reason: 'parent_not_found',
      entityId: 'fr-1',
    });
    expect(res.success).toBe(true);
  });

  it('rejects an unknown dropped reason', () => {
    const res = OpOutcomeV2Schema.safeParse({
      opId: 'op-1',
      result: 'dropped',
      reason: 'made_up_reason',
      entityId: 'fr-1',
    });
    expect(res.success).toBe(false);
  });
});
