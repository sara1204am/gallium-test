// [WIZ-EPIC]
import { withAuth } from '@/server/http/with-auth';
import type { AuthedHandlerContext } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { validateDatasourceUrl, safeFetch } from '@/server/reports/datasource-resolver';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z
  .object({
    url: z.string().url(),
    method: z.enum(['GET', 'POST']).optional().default('GET'),
    headers: z.record(z.string()).optional().default({}),
    params: z.record(z.string()).optional().default({}),
    body: z.string().optional(),
  })
  .strict();

// SSRF protection runs in EVERY environment (no NODE_ENV gate). Delegates to the
// hardened, host-parsing validator in datasource-resolver (IPv6/numeric/private
// ranges). Returns true when the URL must be blocked.
function isPrivateUrl(urlStr: string): boolean {
  try {
    validateDatasourceUrl(urlStr);
    return false;
  } catch {
    return true; // blocked host / bad protocol / invalid URL
  }
}

function interpolate(template: string, params: Record<string, string>): string {
  return template.replace(/\{\{params\.([a-zA-Z0-9_-]+)\}\}/g, (match, key) => {
    return params[key] !== undefined ? params[key] : '';
  });
}

function findFirstArray(val: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(val)) {
    if (val.every((item) => typeof item === 'object' && item !== null)) {
      return val as Record<string, unknown>[];
    }
    return null;
  }
  if (typeof val === 'object' && val !== null) {
    for (const key of Object.keys(val)) {
      const found = findFirstArray((val as Record<string, unknown>)[key]);
      if (found) return found;
    }
  }
  return null;
}

export const POST = withAuth(async (c: AuthedHandlerContext) => {
  let requestBody: unknown;
  try {
    requestBody = await c.req.json();
  } catch {
    return error(400, 'invalid_json_payload');
  }

  const parsed = schema.safeParse(requestBody);
  if (!parsed.success) {
    return error(400, 'invalid_body', parsed.error.flatten());
  }

  const { url: urlTemplate, method, headers: clientHeaders, params, body: bodyTemplate } = parsed.data;

  // Interpolate parameters in URL and Body
  const interpolatedUrl = interpolate(urlTemplate, params);
  const interpolatedBody = bodyTemplate ? interpolate(bodyTemplate, params) : undefined;

  // Validate URL (SSRF check)
  if (isPrivateUrl(interpolatedUrl)) {
    return json({
      rows: [],
      totalRows: 0,
      columns: [],
      error: 'Acceso denegado: No se permiten URLs privadas o locales.',
      statusCode: 403,
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout

  try {
    const headers: Record<string, string> = { ...clientHeaders };
    if (method === 'POST' && interpolatedBody && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    // safeFetch re-validates every redirect Location against SSRF (redirect:'manual'),
    // closing the "public URL 302s to 127.0.0.1" bypass that raw fetch (redirect:
    // 'follow') allowed (RPT-P1-003).
    const res = await safeFetch(interpolatedUrl, {
      method,
      headers,
      body: method === 'POST' ? interpolatedBody : undefined,
      signal: controller.signal,
    });

    if (!res.ok) {
      const responseText = await res.text().catch(() => '');
      return json({
        rows: [],
        totalRows: 0,
        columns: [],
        error: `API respondió con código de error ${res.status}: ${res.statusText}`,
        statusCode: res.status,
        rawResponse: responseText.slice(0, 1000),
      });
    }

    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return json({
        rows: [],
        totalRows: 0,
        columns: [],
        error: 'La respuesta de la API no es un JSON válido.',
        statusCode: res.status,
        rawResponse: text.slice(0, 1000),
      });
    }

    // Try to find the array of data in the response
    let rows: Record<string, unknown>[] | null = null;
    if (Array.isArray(data)) {
      if (data.every((item) => typeof item === 'object' && item !== null)) {
        rows = data as Record<string, unknown>[];
      }
    } else if (typeof data === 'object' && data !== null) {
      rows = findFirstArray(data);
    }

    if (!rows) {
      return json({
        rows: [],
        totalRows: 0,
        columns: [],
        error: 'No se encontró un listado (array de objetos) en la respuesta del JSON.',
        rawResponse: data,
        statusCode: res.status,
      });
    }

    const maxRows = 500;
    const truncatedRows = rows.slice(0, maxRows);
    const columns = truncatedRows.length > 0 
      ? [...new Set(truncatedRows.flatMap((r) => Object.keys(r)))]
      : [];

    return json({
      rows: truncatedRows,
      totalRows: rows.length,
      columns,
      statusCode: res.status,
    });

  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return json({
      rows: [],
      totalRows: 0,
      columns: [],
      error: isAbort ? 'La petición expiró (límite de 15 segundos).' : 'Error de conexión con la API externa.',
      statusCode: 500,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}, { csrf: false });
