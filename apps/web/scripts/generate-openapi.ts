// Generates public/openapi.json from all Zod request/response schemas.
// Run: pnpm generate:openapi
// Hooked into the build via package.json prebuild script.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';

// Must run before any .openapi() calls made by the registry.
extendZodWithOpenApi(z);

// ── Schema imports (after extendZodWithOpenApi) ───────────────────────────────
import {
  loginInputSchema,
  signupInputSchema,
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
} from '../src/server/http/schemas/auth.js';
import {
  beneficiaryCreateSchema,
  beneficiaryUpdateSchema,
  beneficiaryListQuerySchema,
} from '../src/server/http/schemas/beneficiary.js';
import {
  officeCreateSchema,
  officeUpdateSchema,
} from '../src/server/http/schemas/office.js';
import {
  autoSuggestInputSchema,
  translateInputSchema,
  explainInputSchema,
  askDocumentSchema,
} from '../src/server/http/schemas/ai.js';
import { semanticSearchSchema } from '../src/server/http/schemas/search.js';
import { createTemplateSchema } from '../src/server/http/schemas/report.js';
import { customQueryDefinitionSchema } from '@ga10/shared';

// ── Registry ─────────────────────────────────────────────────────────────────
const registry = new OpenAPIRegistry();

// ── Reusable response shapes ──────────────────────────────────────────────────
const ErrorSchema = registry.register(
  'ErrorResponse',
  z.object({ error: z.object({ code: z.string(), details: z.unknown().optional() }) }),
);

const CursorPageMeta = z.object({
  nextCursor: z.string().nullable(),
  total: z.number().int().optional(),
});

// ── Auth ──────────────────────────────────────────────────────────────────────
registry.register('LoginInput', loginInputSchema);
registry.register('SignupInput', signupInputSchema);
registry.register('ForgotPasswordInput', forgotPasswordInputSchema);
registry.register('ResetPasswordInput', resetPasswordInputSchema);

const TokenResponse = registry.register(
  'TokenResponse',
  z.object({ user: z.object({ id: z.string(), email: z.string(), roles: z.array(z.string()) }) }),
);

registry.registerPath({
  method: 'post',
  path: '/api/auth/login',
  summary: 'Log in with email + password',
  tags: ['Auth'],
  request: { body: { content: { 'application/json': { schema: loginInputSchema } } } },
  responses: {
    200: { description: 'Authenticated; sets ga10_token + ga10_csrf cookies', content: { 'application/json': { schema: TokenResponse } } },
    401: { description: 'Invalid credentials', content: { 'application/json': { schema: ErrorSchema } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/logout',
  summary: 'Clear auth cookies',
  tags: ['Auth'],
  responses: { 200: { description: 'Logged out' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/refresh',
  summary: 'Rotate access token using refresh cookie',
  tags: ['Auth'],
  responses: {
    200: { description: 'New access token issued', content: { 'application/json': { schema: TokenResponse } } },
    401: { description: 'Refresh token missing or expired', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ── Beneficiaries ─────────────────────────────────────────────────────────────
registry.register('BeneficiaryCreate', beneficiaryCreateSchema);
registry.register('BeneficiaryUpdate', beneficiaryUpdateSchema);

const BeneficiaryRow = registry.register(
  'BeneficiaryRow',
  z.object({
    id: z.string().uuid(),
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    email: z.string().nullable(),
    username: z.string().nullable(),
    status: z.string().nullable(),
    officeId: z.string().nullable(),
    softDelete: z.boolean().nullable(),
    createdAt: z.string().nullable(),
    version: z.number().int(),
    office: z.object({ id: z.string(), name: z.string().nullable(), code: z.string() }).nullable(),
  }),
);

const BeneficiaryPage = registry.register(
  'BeneficiaryPage',
  z.object({ rows: z.array(BeneficiaryRow), ...CursorPageMeta.shape }),
);

registry.registerPath({
  method: 'get',
  path: '/api/beneficiaries',
  summary: 'List beneficiaries (cursor-paginated)',
  tags: ['Beneficiaries'],
  request: { query: beneficiaryListQuerySchema },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: BeneficiaryPage } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/beneficiaries',
  summary: 'Create a beneficiary',
  tags: ['Beneficiaries'],
  request: { body: { content: { 'application/json': { schema: beneficiaryCreateSchema } } } },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: BeneficiaryRow } } },
    400: { description: 'Validation error', content: { 'application/json': { schema: ErrorSchema } } },
    409: { description: 'Email or username already taken', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/beneficiaries/{id}',
  summary: 'Get a single beneficiary',
  tags: ['Beneficiaries'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: BeneficiaryRow } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/beneficiaries/{id}',
  summary: 'Update a beneficiary',
  tags: ['Beneficiaries'],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: beneficiaryUpdateSchema } } },
  },
  responses: {
    200: { description: 'Updated', content: { 'application/json': { schema: BeneficiaryRow } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/beneficiaries/{id}',
  summary: 'Soft-delete a beneficiary',
  tags: ['Beneficiaries'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Deleted' }, 404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } } },
});

registry.registerPath({
  method: 'post',
  path: '/api/beneficiaries/{id}/restore',
  summary: 'Restore a soft-deleted beneficiary',
  tags: ['Beneficiaries'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: 'Restored', content: { 'application/json': { schema: BeneficiaryRow } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ── Offices ───────────────────────────────────────────────────────────────────
registry.register('OfficeCreate', officeCreateSchema);
registry.register('OfficeUpdate', officeUpdateSchema);

const OfficeRow = registry.register(
  'OfficeRow',
  z.object({
    id: z.string().uuid(),
    name: z.string().nullable(),
    code: z.string(),
    status: z.boolean().nullable(),
    softDelete: z.boolean().nullable(),
    officeDependencyId: z.string().nullable(),
  }),
);

registry.registerPath({
  method: 'get',
  path: '/api/offices',
  summary: 'List offices',
  tags: ['Offices'],
  responses: { 200: { description: 'OK', content: { 'application/json': { schema: z.object({ rows: z.array(OfficeRow) }) } } } },
});

registry.registerPath({
  method: 'post',
  path: '/api/offices',
  summary: 'Create an office',
  tags: ['Offices'],
  request: { body: { content: { 'application/json': { schema: officeCreateSchema } } } },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: OfficeRow } } },
    409: { description: 'Code already taken', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/offices/{id}',
  summary: 'Update an office',
  tags: ['Offices'],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: officeUpdateSchema } } },
  },
  responses: { 200: { description: 'Updated', content: { 'application/json': { schema: OfficeRow } } } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/offices/{id}',
  summary: 'Soft-delete an office',
  tags: ['Offices'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Deleted' } },
});

// ── AI ────────────────────────────────────────────────────────────────────────
registry.register('AutoSuggestInput', autoSuggestInputSchema);
registry.register('TranslateInput', translateInputSchema);
registry.register('ExplainInput', explainInputSchema);
registry.register('AskDocumentInput', askDocumentSchema);

const AutoSuggestResult = registry.register(
  'AutoSuggestResult',
  z.object({ suggestions: z.array(z.object({ value: z.string(), confidence: z.number(), reason: z.string().optional() })) }),
);

const ExplainResult = registry.register(
  'ExplainResult',
  z.object({ explanation: z.string(), model: z.string() }),
);

const AskDocumentResult = registry.register(
  'AskDocumentResult',
  z.object({
    answer: z.string(),
    citations: z.array(z.object({ libraryId: z.string(), libraryName: z.string(), chunkIndex: z.number().int(), excerpt: z.string(), score: z.number() })),
    model: z.string(),
  }),
);

registry.registerPath({
  method: 'post',
  path: '/api/ai/suggest',
  summary: 'Auto-suggest field values using LLM',
  tags: ['AI'],
  request: { body: { content: { 'application/json': { schema: autoSuggestInputSchema } } } },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: AutoSuggestResult } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorSchema } } },
    502: { description: 'Upstream AI error', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/ai/translate',
  summary: 'Translate a UI string to one or more locales',
  tags: ['AI'],
  request: { body: { content: { 'application/json': { schema: translateInputSchema } } } },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: z.object({ translations: z.record(z.string(), z.string()) }) } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/ai/explain',
  summary: 'Generate a plain-language summary of a record',
  tags: ['AI'],
  request: { body: { content: { 'application/json': { schema: explainInputSchema } } } },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: ExplainResult } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/ai/ask-document',
  summary: 'Cross-library document Q&A (RAG)',
  tags: ['AI'],
  request: { body: { content: { 'application/json': { schema: askDocumentSchema } } } },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: AskDocumentResult } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ── Search ────────────────────────────────────────────────────────────────────
registry.register('SearchQuery', semanticSearchSchema);

registry.registerPath({
  method: 'get',
  path: '/api/search',
  summary: 'Global semantic + keyword search',
  tags: ['Search'],
  request: { query: semanticSearchSchema },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: z.object({ results: z.array(z.object({ id: z.string(), type: z.string(), title: z.string(), excerpt: z.string().optional(), score: z.number().optional() })) }) } } },
  },
});

// ── Reports ───────────────────────────────────────────────────────────────────
registry.register('CreateTemplate', createTemplateSchema);

registry.registerPath({
  method: 'post',
  path: '/api/reports',
  summary: 'Enqueue a report run job',
  tags: ['Reports'],
  request: { body: { content: { 'application/json': { schema: z.object({ templateId: z.string().uuid(), params: z.record(z.string(), z.unknown()).optional(), format: z.enum(['html', 'csv', 'xlsx']).default('html') }) } } } },
  responses: {
    202: { description: 'Job accepted', content: { 'application/json': { schema: z.object({ jobId: z.string() }) } } },
    400: { description: 'Unknown query key', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ── Query Builder & Report Definitions ───────────────────────────────────────
const QueryBuilderSchemaResponse = registry.register(
  'QueryBuilderSchemaResponse',
  z.object({
    schema: z.record(
      z.string(),
      z.object({
        name: z.string(),
        fields: z.record(z.string(), z.string()),
        allowedRelations: z.array(z.string()),
      })
    )
  })
);

const SuggestRelationsInput = registry.register(
  'SuggestRelationsInput',
  z.object({
    models: z.array(z.string().min(1)).min(1),
  })
);

const SuggestRelationsResponse = registry.register(
  'SuggestRelationsResponse',
  z.object({
    relations: z.array(z.array(z.string())),
  })
);

const CustomQueryDefinitionSchema = registry.register(
  'CustomQueryDefinition',
  customQueryDefinitionSchema
);

const QueryBuilderDefinitionsListResponse = registry.register(
  'QueryBuilderDefinitionsListResponse',
  z.object({
    items: z.array(z.any()), // custom_query_definition records
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
);

registry.registerPath({
  method: 'get',
  path: '/api/reports/query-builder/schema',
  summary: 'Get the reportable models schema with allowed relations',
  tags: ['Reports'],
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: QueryBuilderSchemaResponse } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    403: { description: 'Forbidden', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/reports/ai/suggest-relations',
  summary: 'Suggest relation paths connecting selected models using LLM',
  tags: ['AI'],
  request: { body: { content: { 'application/json': { schema: SuggestRelationsInput } } } },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: SuggestRelationsResponse } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/reports/query-builder/definitions',
  summary: 'List custom query definitions (paginated)',
  tags: ['Reports'],
  request: {
    query: z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(10),
    }),
  },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: QueryBuilderDefinitionsListResponse } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/reports/query-builder/definitions',
  summary: 'Create a custom query definition',
  tags: ['Reports'],
  request: { body: { content: { 'application/json': { schema: CustomQueryDefinitionSchema } } } },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: z.any() } } },
    400: { description: 'Validation error', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/reports/query-builder/definitions/{id}',
  summary: 'Get a custom query definition by ID',
  tags: ['Reports'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: 'OK', content: { 'application/json': { schema: z.any() } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/reports/query-builder/definitions/{id}',
  summary: 'Update a custom query definition by ID',
  tags: ['Reports'],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: { content: { 'application/json': { schema: CustomQueryDefinitionSchema } } },
  },
  responses: {
    200: { description: 'Updated', content: { 'application/json': { schema: z.any() } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/reports/query-builder/definitions/{id}',
  summary: 'Soft-delete a custom query definition by ID',
  tags: ['Reports'],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: 'Deleted', content: { 'application/json': { schema: z.object({ success: z.boolean() }) } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ── Generate ──────────────────────────────────────────────────────────────────
const generator = new OpenApiGeneratorV31(registry.definitions);

const document = generator.generateDocument({
  openapi: '3.1.0',
  info: {
    title: 'Gallium API',
    version: '2.0.0',
    description: 'Gallium Next.js platform — auto-generated from Zod schemas.',
  },
  servers: [{ url: '/', description: 'Relative (same origin)' }],
  tags: [
    { name: 'Auth', description: 'Authentication & session management' },
    { name: 'Beneficiaries', description: 'Beneficiary CRUD' },
    { name: 'Offices', description: 'Office hierarchy management' },
    { name: 'AI', description: 'LLM-powered features' },
    { name: 'Search', description: 'Global search' },
    { name: 'Reports', description: 'Parametric report runner' },
  ],
});

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public');
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, 'openapi.json');
writeFileSync(outPath, JSON.stringify(document, null, 2));
console.log(`openapi.json written to ${outPath}`);
