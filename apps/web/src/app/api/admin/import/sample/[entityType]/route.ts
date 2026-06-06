import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { discoverEntityFields, discoverImportableModelNames } from '@/server/services/data-import-autodiscovery.service';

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

export const GET = withAuth<{ entityType: string }>(async ({ claims, params }) => {
  if (!(await enforce(claims.roles, `data_import:${params.entityType}`, 'read'))) {
    throw new ForbiddenError('data_import_read_denied');
  }

  const { entityType } = params;
  const importableModels = discoverImportableModelNames();
  if (!importableModels.includes(entityType)) {
    throw new ValidationError('unsupported_entity');
  }

  const fields = discoverEntityFields(entityType);
  const headers = fields.map((f) => f.name);
  const rows = [0, 1, 2].map((i) =>
    fields.map((f) => generateSampleValue(f.name, f.type, i)).join(','),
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
