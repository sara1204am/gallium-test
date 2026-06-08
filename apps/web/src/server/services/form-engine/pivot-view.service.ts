import type { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { slugify } from './package-builder.service';
import { logger } from '../../logger';

export interface PivotViewConfig {
  formDefinitionId: string;
  formSlug: string;
  fields: Array<{ key: string; type: string }>;
}

export interface PivotViewResult {
  viewName: string;
  fieldKeys: string[];
  fieldTypes: Record<string, string>;
  rowsAffected: number;
}

const VIEW_PREFIX = 'fmpv_';
const VIEW_NAME_REGEX = /^[a-z0-9_]{1,60}$/;

function fieldToSqlType(type: string): string {
  switch (type) {
    case 'number':
    case 'calculate':
      return 'NUMERIC';
    case 'checkbox':
    case 'switch':
      return 'BOOLEAN';
    case 'datetime':
      return 'TIMESTAMPTZ';
    case 'date':
      return 'DATE';
    default:
      return 'TEXT';
  }
}

function validateViewName(name: string): boolean {
  return VIEW_NAME_REGEX.test(name);
}

export async function createOrReplacePivotView(
  tx: Prisma.TransactionClient,
  config: PivotViewConfig,
): Promise<PivotViewResult> {
  const slug = slugify(config.formSlug);
  const viewName = `${VIEW_PREFIX}${slug}`;

  if (!validateViewName(viewName)) {
    throw new Error(`Invalid view name: ${viewName}`);
  }

  const fieldKeys = config.fields.map(f => f.key);
  const fieldTypes: Record<string, string> = {};

  if (config.fields.length > 100) {
    logger.warn({ viewName, fieldCount: config.fields.length }, 'pivot-view: wide form > 100 fields');
  }

  const columnDefs = config.fields.map(f => {
    const sqlType = fieldToSqlType(f.type);
    fieldTypes[f.key] = sqlType;
    if (sqlType === 'TEXT') {
      return `MAX(CASE WHEN fv.field_key = '${f.key}' THEN fv.value_text END) AS "${f.key}"`;
    }
    return `MAX(CASE WHEN fv.field_key = '${f.key}' THEN fv.value_text::${sqlType} END) AS "${f.key}"`;
  });

  await tx.$executeRawUnsafe(`DROP MATERIALIZED VIEW IF EXISTS "${viewName}" CASCADE`);

  const selectCols = columnDefs.length > 0 ? `,\n      ${columnDefs.join(',\n      ')}` : '';
  const createSql = `
    CREATE MATERIALIZED VIEW "${viewName}" AS
    SELECT
      r.id            AS response_id,
      r.submitted_at,
      r.user_id,
      r.record_id,
      r.record_model,
      r.status,
      r.schema_version${selectCols}
    FROM form_response r
    LEFT JOIN form_field_value fv
      ON fv.response_id = r.id AND fv.form_id = '${config.formDefinitionId}'
    WHERE r.form_definition_id = '${config.formDefinitionId}'
    GROUP BY r.id, r.submitted_at, r.user_id, r.record_id, r.record_model, r.status, r.schema_version
  `;

  await tx.$executeRawUnsafe(createSql);
  await tx.$executeRawUnsafe(`CREATE UNIQUE INDEX ON "${viewName}"(response_id)`);

  const comment = `Form pivot — ${config.formSlug} (published: ${new Date().toISOString().split('T')[0]})`;
  await tx.$executeRawUnsafe(`COMMENT ON MATERIALIZED VIEW "${viewName}" IS '${comment.replace(/'/g, "''")}'`);

  const countResult = await tx.$queryRawUnsafe<{ count: bigint }[]>(
    `SELECT COUNT(*) as count FROM "${viewName}"`,
  );
  const rowsAffected = Number(countResult[0]?.count ?? 0);

  logger.info({ viewName, rowsAffected, fieldCount: fieldKeys.length }, 'pivot view created');

  return { viewName, fieldKeys, fieldTypes, rowsAffected };
}

export async function refreshPivotView(
  prisma: PrismaClient,
  viewName: string,
): Promise<void> {
  if (!VIEW_NAME_REGEX.test(viewName)) {
    throw new Error(`Invalid view name: ${viewName}`);
  }
  await prisma.$executeRawUnsafe(
    `REFRESH MATERIALIZED VIEW CONCURRENTLY "${viewName}"`,
  );
}
