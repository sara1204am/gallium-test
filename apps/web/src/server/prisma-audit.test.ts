import { describe, it, expect, vi, beforeEach } from 'vitest';

const addMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('./queues/entity-audit.queue', () => ({
  entityAuditQueue: { add: addMock },
}));
vi.mock('./logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { withAuditExtension, auditContext } from './prisma-audit';
import { logger } from './logger';

function makeFakeClient(createImpl: (args: unknown) => Promise<unknown>) {
  const auditCreate = vi.fn().mockResolvedValue({ id: 'log-1' });
  const client = {
    entity_audit_log: { create: auditCreate },
    $extends(ext: any) {
      const hook = ext.query.$allModels.$allOperations;
      const proxy = (model: string) => ({
        create: (args: unknown) =>
          hook({ model, operation: 'create', args, query: createImpl }),
      });
      return { office: proxy('office'), user: proxy('user'), entity_audit_log: { create: auditCreate } };
    },
  };
  return { client, auditCreate };
}

describe('prisma-audit: office synchronous audit', () => {
  beforeEach(() => { addMock.mockClear(); });

  it('writes entity_audit_log synchronously for office and does NOT enqueue', async () => {
    const { client, auditCreate } = makeFakeClient(async () => ({ id: 'office-1' }));
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.office.create({ data: { code: 'HQ' } });
    });

    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ model: 'office', entityId: 'office-1', operation: 'create', userId: 'user-9', diffJson: { data: { code: 'HQ' } } }),
    });
    expect(addMock).not.toHaveBeenCalled();
  });

  it('still enqueues (BullMQ) for non-office audited models', async () => {
    const { client, auditCreate } = makeFakeClient(async () => ({ id: 'user-1' }));
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.user.create({ data: { email: 'a@b.c' } });
    });

    expect(addMock).toHaveBeenCalledTimes(1);
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('does not throw and still returns the office result when the audit write fails', async () => {
    const { client, auditCreate } = makeFakeClient(async () => ({ id: 'office-1' }));
    auditCreate.mockRejectedValueOnce(new Error('DB down'));
    const extended = withAuditExtension(client as never) as any;

    let res: unknown;
    await auditContext.run({ userId: 'user-9' }, async () => {
      res = await extended.office.create({ data: { code: 'HQ' } });
    });

    expect(res).toEqual({ id: 'office-1' });
    expect(addMock).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });
});
