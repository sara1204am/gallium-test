// PDF export endpoint. Renders a form response to a PDF with
// @react-pdf/renderer (the same component the browser download path uses),
// pulling branding from the authoring workbench form's `pdfSettings`.
// `?format=json` returns the raw payload instead, for the client-side
// react-to-print flow.
//
// Restored + adapted from master. Change vs master: branding lives on
// `fe_workbench_form` (matched by uid = slug), not the old
// `form_engine_workbench_form` model name.

import { z } from 'zod';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { createElement, type ReactElement } from 'react';
import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import type { FormField } from '@ga10/shared';
import {
  FormResponsePdf,
  type PdfSettings,
} from '@/components/forms/pdf/FormResponsePdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({ format: z.enum(['pdf', 'json']).default('pdf') });

export const GET = withAuth<{ responseId: string }>(async ({ req, ctx, params }) => {
  const { responseId } = params;
  const { format } = querySchema.parse({
    format: req.nextUrl.searchParams.get('format') ?? undefined,
  });

  const response = await ctx.prisma.form_response.findUnique({
    where: { id: responseId },
    select: {
      id: true,
      formDefinitionId: true,
      values: true,
      schemaVersion: true,
      recordId: true,
      recordModel: true,
      submittedAt: true,
      formDefinition: { select: { id: true, slug: true, name: true, fields: true } },
    },
  });
  if (!response) throw new NotFoundError('response_not_found');

  // Form access enforcement before exposing any payload.
  const scope = `form:${response.formDefinition.slug}`;
  const allowed = await enforce(ctx.user?.roles ?? [], scope, 'read');
  if (!allowed) throw new ForbiddenError('form_access_denied');

  const fields = Array.isArray(response.formDefinition.fields)
    ? (response.formDefinition.fields as unknown as FormField[])
    : [];
  const values = (response.values as Record<string, unknown>) ?? {};

  if (format === 'json') {
    return json({
      response: {
        id: response.id,
        formId: response.formDefinitionId,
        formSlug: response.formDefinition.slug,
        formName: response.formDefinition.name,
        schemaVersion: response.schemaVersion,
        recordId: response.recordId,
        recordModel: response.recordModel,
        values,
        fields,
      },
    });
  }

  // Branding lives on the authoring workbench form (matched by uid = slug).
  const wb = await ctx.prisma.fe_workbench_form.findUnique({
    where: { uid: response.formDefinition.slug },
    select: { pdfSettings: true },
  });
  const settings = (wb?.pdfSettings as PdfSettings | null) ?? undefined;

  const doc = createElement(FormResponsePdf, {
    formName: response.formDefinition.name,
    fields,
    values,
    settings,
    submittedAt: response.submittedAt.toISOString().slice(0, 16).replace('T', ' '),
  }) as unknown as ReactElement<DocumentProps>;
  const buffer = await renderToBuffer(doc);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="response-${response.id.slice(0, 8)}.pdf"`,
      'cache-control': 'no-store',
    },
  });
});
