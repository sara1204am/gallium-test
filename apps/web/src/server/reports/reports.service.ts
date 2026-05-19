import Handlebars from 'handlebars';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce } from '../auth/acl';
import {
  create,
  findAll,
  findById,
} from '../repositories/report-template.repository';
import { listQueryKeys, runQuery } from './runner';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface ParamDef {
  name: string;
  label: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
  default?: string | number | boolean;
}

export interface ReportTemplateListItem {
  id: string;
  name: string;
  description: string | null;
  queryKey: string;
  parameters: ParamDef[];
  active: boolean;
  createdAt: string;
}

export interface ReportTemplateFull extends ReportTemplateListItem {
  template: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function requireRead(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'report:*', 'read'))) throw new ForbiddenError('report_read_denied');
}

async function requireCreate(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'report:*', 'write'))) throw new ForbiddenError('report_create_denied');
}

function toParamDefs(raw: unknown): ParamDef[] {
  if (!Array.isArray(raw)) return [];
  return raw as ParamDef[];
}

// ─── Service ─────────────────────────────────────────────────────────────────

export async function listTemplates(
  ctx: RequestContext,
  roles: string[],
): Promise<ReportTemplateListItem[]> {
  await requireRead(roles);
  const rows = await findAll(ctx.prisma);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? null,
    queryKey: r.queryKey,
    parameters: toParamDefs(r.parameters),
    active: r.active,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getTemplate(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<ReportTemplateFull> {
  await requireRead(roles);
  const row = await findById(ctx.prisma, id);
  if (!row) throw new NotFoundError('report_not_found');
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    queryKey: row.queryKey,
    parameters: toParamDefs(row.parameters),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    template: row.template,
  };
}

export interface CreateTemplateInput {
  name: string;
  description?: string;
  queryKey: string;
  parameters: ParamDef[];
  template: string;
}

export async function createTemplate(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: CreateTemplateInput,
): Promise<ReportTemplateFull> {
  await requireCreate(roles);

  // Validate queryKey against whitelist
  const validKeys = listQueryKeys().map((q) => q.key);
  if (!validKeys.includes(input.queryKey)) {
    throw new ValidationError({ queryKey: [`unknown query key: ${input.queryKey}`] });
  }

  // Pre-compile to catch template syntax errors before storing
  try {
    Handlebars.precompile(input.template);
  } catch (e) {
    throw new ValidationError({ template: [`invalid Handlebars template: ${(e as Error).message}`] });
  }

  const row = await create(ctx.prisma, {
    name: input.name,
    description: input.description,
    queryKey: input.queryKey,
    // biome-ignore lint/suspicious/noExplicitAny: Prisma Json column — ParamDef[] is valid at runtime
    parameters: input.parameters as any,
    template: input.template,
    createdBy: userId,
  });

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    queryKey: row.queryKey,
    parameters: toParamDefs(row.parameters),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    template: row.template,
  };
}

export async function renderReport(
  ctx: RequestContext,
  roles: string[],
  id: string,
  rawParams: Record<string, unknown>,
): Promise<string> {
  await requireRead(roles);
  const row = await findById(ctx.prisma, id);
  if (!row?.active) throw new NotFoundError('report_not_found');

  const t0 = Date.now();
  const data = await runQuery(ctx.prisma, row.queryKey, rawParams);
  const compiled = Handlebars.compile(row.template, { noEscape: false });
  const html = compiled(data);

  const rowCount = Array.isArray((data as { rows?: unknown[] }).rows)
    ? (data as { rows: unknown[] }).rows.length
    : undefined;

  if (ctx.user) {
    await ctx.prisma.report_execution.create({
      data: {
        templateId: id,
        userId: ctx.user.id,
        params: rawParams as never,
        format: 'html',
        rowCount: rowCount ?? null,
        durationMs: Date.now() - t0,
      },
    }).catch(() => null);
  }

  return html;
}

export interface ExportResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

export async function exportReport(
  ctx: RequestContext,
  roles: string[],
  id: string,
  rawParams: Record<string, unknown>,
  format: 'csv' | 'xlsx',
): Promise<ExportResult> {
  await requireRead(roles);
  const row = await findById(ctx.prisma, id);
  if (!row?.active) throw new NotFoundError('report_not_found');

  const t0 = Date.now();
  const data = await runQuery(ctx.prisma, row.queryKey, rawParams) as { rows?: Record<string, unknown>[] };
  const rows: Record<string, unknown>[] = Array.isArray(data.rows) ? data.rows : [];

  let buffer: Buffer;
  let contentType: string;

  if (format === 'csv') {
    // biome-ignore lint/style/noNonNullAssertion: rows.length > 0 checked above
    const headers = rows.length > 0 ? Object.keys(rows[0]!) : [];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        headers.map((h) => {
          const v = String(r[h] ?? '');
          return v.includes(',') || v.includes('"') || v.includes('\n')
            ? `"${v.replace(/"/g, '""')}"`
            : v;
        }).join(','),
      ),
    ];
    buffer = Buffer.from(lines.join('\n'), 'utf-8');
    contentType = 'text/csv; charset=utf-8';
  } else {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(row.name.slice(0, 31));
    if (rows.length > 0) {
      // biome-ignore lint/style/noNonNullAssertion: rows.length > 0 checked above
      const headers = Object.keys(rows[0]!);
      ws.columns = headers.map((h) => ({ header: h, key: h, width: 18 }));
      ws.getRow(1).font = { bold: true };
      for (const r of rows) ws.addRow(r);
    }
    buffer = Buffer.from(await wb.xlsx.writeBuffer());
    contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }

  if (ctx.user) {
    await ctx.prisma.report_execution.create({
      data: {
        templateId: id,
        userId: ctx.user.id,
        params: rawParams as never,
        format,
        rowCount: rows.length,
        durationMs: Date.now() - t0,
      },
    }).catch(() => null);
  }

  const safeName = row.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  return {
    buffer,
    contentType,
    filename: `${safeName}.${format}`,
  };
}
