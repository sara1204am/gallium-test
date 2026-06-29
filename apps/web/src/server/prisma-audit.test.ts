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

  it('captures before-state on update (only the written fields, secrets stripped)', async () => {
    // Full prior row is read; only the keys present in `data` (minus secrets)
    // are kept in `before`, and `password` never reaches the stored diff.
    const findUnique = vi.fn().mockResolvedValue({ id: 'ben-1', gradeLevel: 'Grade 8', firstName: 'Ana', password: 'hash-old' });
    const auditCreate = vi.fn().mockResolvedValue({ id: 'log-1' });
    const client = {
      entity_audit_log: { create: auditCreate },
      beneficiary: { findUnique },
      $extends(ext: any) {
        const hook = ext.query.$allModels.$allOperations;
        return {
          beneficiary: {
            update: (args: unknown) =>
              hook({ model: 'beneficiary', operation: 'update', args, query: async () => ({ id: 'ben-1', gradeLevel: 'Grade 9' }) }),
          },
        };
      },
    };
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.beneficiary.update({ where: { id: 'ben-1' }, data: { gradeLevel: 'Grade 9', password: 'hash-new' } });
    });

    expect(findUnique).toHaveBeenCalledWith({ where: { id: 'ben-1' } });
    expect(addMock).toHaveBeenCalledTimes(1);
    const job = addMock.mock.calls[0]?.[1] as { diffJson?: { data?: Record<string, unknown>; before?: Record<string, unknown> } };
    // before holds only the written, non-secret field; data drops the password.
    expect(job.diffJson?.before).toEqual({ gradeLevel: 'Grade 8' });
    expect(job.diffJson?.data).toEqual({ gradeLevel: 'Grade 9' });
  });

  it('records ReportTemplate heavy JSON fields as a marker, keeping lightweight metadata diffable', async () => {
    // canvasJson (the whole visual design) must NOT be stored old+new on every
    // autosave — it is collapsed to '[changed]' in `data` and omitted from
    // `before`, while metadata like name keeps a real old→new diff.
    // NOTE: $allOperations passes the PRISMA MODEL name (`ReportTemplate`),
    // not the DB table (`report_template_v2`) — so both AUDITED_MODELS and the
    // before-state delegate lookup key off the model name.
    const findUnique = vi.fn().mockResolvedValue({
      id: 'tpl-1', name: 'Roster', lifecycleStatus: 'draft',
      canvasJson: { huge: 'a'.repeat(1000) },
    });
    const auditCreate = vi.fn().mockResolvedValue({ id: 'log-1' });
    const client = {
      entity_audit_log: { create: auditCreate },
      ReportTemplate: { findUnique },
      $extends(ext: any) {
        const hook = ext.query.$allModels.$allOperations;
        return {
          ReportTemplate: {
            update: (args: unknown) =>
              hook({ model: 'ReportTemplate', operation: 'update', args, query: async () => ({ id: 'tpl-1' }) }),
          },
        };
      },
    };
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.ReportTemplate.update({
        where: { id: 'tpl-1' },
        data: { name: 'Roster 2026', canvasJson: { huge: 'b'.repeat(1000) } },
      });
    });

    expect(addMock).toHaveBeenCalledTimes(1);
    const job = addMock.mock.calls[0]?.[1] as { diffJson?: { data?: Record<string, unknown>; before?: Record<string, unknown> } };
    // data: name kept verbatim, canvasJson collapsed to the marker.
    expect(job.diffJson?.data).toEqual({ name: 'Roster 2026', canvasJson: '[changed]' });
    // before: name old value kept, canvasJson NOT read/stored.
    expect(job.diffJson?.before).toEqual({ name: 'Roster' });
    expect(job.diffJson?.before).not.toHaveProperty('canvasJson');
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
