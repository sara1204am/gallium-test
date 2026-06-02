/**
 * Tests for GET /api/reports/v1/[slug]/preview.
 *
 * Focus (C-10 / §22): the preview HTML interpolates the template name/slug and
 * the caller-supplied query params as DATA — they MUST be HTML-escaped so a
 * `<script>` param value can't reflect into the page (reflected XSS).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/services/report-api-key.service', () => ({
  verifyApiKey: vi.fn(async () => ({ keyRecord: { id: 'key-1' } })),
}));

vi.mock('@/server/prisma', () => ({
  prisma: { reportTemplate: { findFirst: vi.fn() } },
}));

import { GET } from './route';
import { prisma } from '@/server/prisma';

const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn> };

function template(name: string, parameters: unknown[] = []) {
  return {
    id: 't1', name, slug: 'rep-slug', parameters,
    versions: [{ canvasJson: { schemaVersion: 1, pages: [{ id: 'p1', elements: [] }] } }],
  };
}

function req(qs: string): NextRequest {
  return new NextRequest(`http://localhost/api/reports/v1/rep-slug/preview${qs}`, {
    headers: { 'x-api-key': 'k_test' },
  });
}
const ctx = { params: Promise.resolve({ slug: 'rep-slug' }) };

beforeEach(() => vi.clearAllMocks());

describe('GET /api/reports/v1/[slug]/preview — XSS escaping (C-10)', () => {
  it('escapes a malicious param value (no raw <script> reflected)', async () => {
    pt.findFirst.mockResolvedValue(template('Demo', [{ name: 'q', type: 'string' }]));

    const res = await GET(req('?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E'), ctx);
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes the template name', async () => {
    pt.findFirst.mockResolvedValue(template('<img src=x onerror=alert(1)>'));

    const res = await GET(req(''), ctx);
    const html = await res.text();

    expect(html).not.toContain('<img src=x onerror');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
