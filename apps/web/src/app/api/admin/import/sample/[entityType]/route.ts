import { NextResponse } from 'next/server';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const makeArchive = require('archiver') as (format: string, options?: Record<string, unknown>) => Archiver;

interface Archiver {
  on(event: 'data', handler: (chunk: Buffer) => void): this;
  on(event: 'end' | string, handler: () => void): this;
  on(event: 'error', handler: (err: Error) => void): this;
  append(data: string | Buffer, opts: { name: string }): this;
  finalize(): void;
}
import { withAuth } from '@/server/http/with-auth';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { discoverEntityFields, discoverImportableModelNames } from '@/server/services/data-import-autodiscovery.service';
import { IMPORT_PARENT_CHILD_PAIRS } from '@ga10/shared/schemas/import-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAMPLE_VALUES: Record<string, string[]> = {
  email: ['user@example.com', 'jane@example.com', 'bob@example.com'],
  firstName: ['John', 'Jane', 'Bob'],
  lastName: ['Doe', 'Smith', 'Johnson'],
  birthDate: ['1990-01-15', '1985-06-20', '2000-11-08'],
  phone: ['555-0100', '555-0101', '555-0102'],
  address: ['123 Main St', '456 Oak Ave', '789 Pine Rd'],
  cityCt: ['New York', 'Los Angeles', 'Chicago'],
  regionCt: ['Northeast', 'West Coast', 'Midwest'],
  countryCt: ['USA', 'USA', 'USA'],
  genderCt: ['Male', 'Female', 'Other'],
  gradeLevel: ['Grade 10', 'Grade 12', 'Grade 8'],
  city: ['Springfield', 'Riverside', 'Fairview'],
  name: ['Alpha Office', 'Beta Branch', 'Gamma Center'],
  code: ['OFF-001', 'OFF-002', 'OFF-003'],
  label: ['Category A', 'Category B', 'Category C'],
  value: ['Value 1', 'Value 2', 'Value 3'],
  sortOrder: ['1', '2', '3'],
  active: ['true', 'true', 'false'],
  status: ['active', 'active', 'inactive'],
  username: ['johndoe', 'janesmith', 'bobjohnson'],
  jobCt: ['Manager', 'Developer', 'Analyst'],
  organization: ['Acme Corp', 'Globex Inc', 'Initech'],
  notes: ['First contact', 'Follow-up needed', 'VIP client'],
  contactTypeCt: ['Personal', 'Work', 'Referral'],
  catalogId: ['cat-001', 'cat-001', 'cat-002'],
  officeId: ['off-001', 'off-002', 'off-001'],
  // child entity fields for multi-level samples
  beneficiaryEmail: ['john@example.com', 'jane@example.com', 'bob@example.com'],
  beneficiaryEmailChild: ['john@example.com', 'jane@example.com', 'bob@example.com'],
  portalEmail: ['john.portal@example.com', 'jane.portal@example.com', 'bob.portal@example.com'],
  phoneChild: ['555-1000', '555-1001', '555-1002'],
  portalStatus: ['active', 'active', 'inactive'],
  formDefinitionSlug: ['intake-form', 'follow-up-form', 'health-screening'],
  dueAt: ['2026-07-01', '2026-07-15', '2026-08-01'],
  assignmentNote: ['Initial intake', 'Quarterly follow-up', 'Annual screening'],
  assignmentStatus: ['pending', 'in_progress', 'completed'],
  userId: ['user-001', 'user-002', 'user-003'],
  roleName: ['staff', 'manager', 'viewer'],
};

function generateSampleValue(fieldName: string, fieldType: string, rowIndex: number): string {
  const lower = fieldName.toLowerCase();
  if (SAMPLE_VALUES[lower]) {
    return SAMPLE_VALUES[lower][rowIndex] ?? SAMPLE_VALUES[lower][0]!;
  }
  if (fieldType === 'date') return ['2024-01-15', '2024-06-20', '2024-11-08'][rowIndex]!;
  if (fieldType === 'number') return String([100, 200, 300][rowIndex]!);
  if (fieldType === 'boolean') return String(['true', 'false', 'true'][rowIndex]!);
  const prefixes = ['Sample', 'Another', 'Third'];
  return `${prefixes[rowIndex]!} ${fieldName}`;
}

const CHILD_EXCLUDED = new Set([
  'id', 'createdAt', 'updatedAt', 'softDelete', 'version', 'lastSyncedAt',
  'objectField', 'photo',
]);

function generateCsv(entityType: string): string {
  const fields = discoverEntityFields(entityType);
  const excludedLocal = entityType === 'beneficiary_form_assignment' || entityType === 'user_office'
    ? new Set([...CHILD_EXCLUDED, 'beneficiaryId', 'formDefinitionId', 'userId', 'officeId', 'assignedBy', 'createdAt', 'updatedAt', 'createdAt', 'updatedAt'])
    : entityType === 'person_account'
    ? new Set([...CHILD_EXCLUDED, 'beneficiaryId', 'passwordChangedAt', 'lastLoginAt'])
    : CHILD_EXCLUDED;

  const filtered = fields.filter(f => !excludedLocal.has(f.name));
  const headers = filtered.map(f => f.name);
  const rows = [0, 1, 2].map(i => filtered.map(f => generateSampleValue(f.name, f.type, i)).join(','));
  return [headers.join(','), ...rows].join('\n');
}

function generateChildCsv(parentType: string, childType: string): string {
  const pair = IMPORT_PARENT_CHILD_PAIRS.find(
    p => p.parent.entityType === parentType && p.child.entityType === childType,
  );
  if (!pair) throw new ValidationError('unsupported_parent_child_pair');

  const fields = discoverEntityFields(childType);
  const excluded = new Set(
    childType === 'beneficiary_form_assignment'
      ? [...CHILD_EXCLUDED, 'id', 'beneficiaryId', 'formDefinitionId', 'assignedBy', 'createdAt', 'updatedAt']
      : childType === 'person_account'
      ? [...CHILD_EXCLUDED, 'id', 'beneficiaryId', 'passwordChangedAt', 'lastLoginAt']
      : [...CHILD_EXCLUDED, 'id', 'userId', 'officeId', 'updatedAt'],
  );
  const filtered = fields.filter(f => !excluded.has(f.name) && f.name !== pair.parent.keyColumn);

  const fkColumnName = `parent_${pair.parent.keyColumn}`;
  const headers = [...filtered.map(f => f.name), fkColumnName];
  const rows = [0, 1, 2].map(i =>
    [...filtered.map(f => generateSampleValue(f.name, f.type, i)),
    generateSampleValue(pair.parent.keyColumn, 'string', i)].join(','),
  );
  return [headers.join(','), ...rows].join('\n');
}

export const GET = withAuth<{ entityType: string }>(async ({ claims, params, req }) => {
  const { entityType } = params;
  const url = new URL(req.url);
  const childEntityType = url.searchParams.get('childEntityType');

  if (!(await enforce(claims.roles, `data_import:${entityType}`, 'read'))) {
    throw new ForbiddenError('data_import_read_denied');
  }

  const importableModels = discoverImportableModelNames();
  if (!importableModels.includes(entityType)) {
    throw new ValidationError('unsupported_entity');
  }

  if (childEntityType) {
    const pair = IMPORT_PARENT_CHILD_PAIRS.find(
      p => p.parent.entityType === entityType && p.child.entityType === childEntityType,
    );
    if (!pair) {
      throw new ValidationError('unsupported_parent_child_pair');
    }

    const parentCsv = generateCsv(entityType);
    const childCsv = generateChildCsv(entityType, childEntityType);

    return new Promise<NextResponse>((resolve, reject) => {
      const archive = makeArchive('zip', { zlib: { level: 9 } });
      const chunks: Buffer[] = [];
      archive.on('data', (chunk: Buffer) => { chunks.push(chunk); });
      archive.on('end', () => {
        const zipBuffer = Buffer.concat(chunks);
        resolve(new NextResponse(zipBuffer, {
          status: 200,
          headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${entityType}-${childEntityType}-sample.zip"`,
          },
        }));
      });
      archive.on('error', (err: Error) => { reject(err); });
      archive.append(parentCsv, { name: `${entityType}.csv` });
      archive.append(childCsv, { name: `${childEntityType}.csv` });
      archive.finalize();
    });
  }

  const fields = discoverEntityFields(entityType);
  const headers = fields.map(f => f.name);
  const rows = [0, 1, 2].map(i =>
    fields.map(f => generateSampleValue(f.name, f.type, i)).join(','),
  );
  const csv = [headers.join(','), ...rows].join('\n');

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${entityType}-sample.csv"`,
    },
  });
}, { csrf: false });
