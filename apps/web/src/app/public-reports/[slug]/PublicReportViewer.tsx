'use client';

import { useState } from 'react';
import type { ParameterDef } from '@ga10/shared';

interface Props {
  templateId: string;
  templateName: string;
  slug: string;
  description?: string;
  paramDefs: ParameterDef[];
  paramsLocked: boolean;
  showWatermark: boolean;
  requireCaptcha: boolean;
  rateLimited: boolean;
}

export default function PublicReportViewer({
  templateId,
  templateName,
  description,
  paramDefs,
  paramsLocked,
  showWatermark,
  requireCaptcha,
  rateLimited,
}: Props) {
  const [params, setParams] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Captcha gate. PRODUCTION: replace this checkbox with a real captcha widget
  // (Cloudflare Turnstile / hCaptcha / reCAPTCHA) whose onSuccess callback sets
  // the provider-issued token here. The server verifies the token in
  // /api/reports/generate/public (see verifyCaptcha there). The checkbox below
  // is a minimal stand-in that produces a non-empty token so the server gate
  // is exercised end-to-end without a provider wired.
  const [captchaToken, setCaptchaToken] = useState<string>('');

  if (rateLimited) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 text-center">
        <div>
          <p className="text-lg font-semibold">Too many requests</p>
          <p className="text-muted-foreground mt-2 text-sm">
            Please try again later.
          </p>
        </div>
      </div>
    );
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/reports/generate/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId,
          params: paramsLocked ? {} : params,
          ...(requireCaptcha ? { captchaToken } : {}),
        }),
      });

      if (!res.ok) {
        const body = (await res.json()) as { error?: { code?: string } };
        setError(body.error?.code ?? 'generation_failed');
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('network_error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-8">
      <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">{templateName}</h1>
        {description && (
          <p className="text-muted-foreground mt-1 text-sm">{description}</p>
        )}

        {showWatermark && (
          <div className="mt-3 rounded border border-yellow-200 bg-yellow-50 px-3 py-2 text-xs text-yellow-800">
            This document will be marked as <strong>Unofficial copy</strong>.
          </div>
        )}

        <form onSubmit={handleGenerate} className="mt-6 space-y-4">
          {!paramsLocked &&
            paramDefs.map((param) => (
              <div key={param.name}>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  {param.label ?? param.name}
                  {param.required && <span className="ml-1 text-red-500">*</span>}
                </label>
                <input
                  type={param.type === 'number' ? 'number' : param.type === 'date' ? 'date' : 'text'}
                  required={param.required}
                  value={params[param.name] ?? ''}
                  onChange={(e) =>
                    setParams((prev) => ({ ...prev, [param.name]: e.target.value }))
                  }
                  className="w-full rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ))}

          {requireCaptcha && (
            <label className="flex items-center gap-2 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={captchaToken.length > 0}
                onChange={(e) =>
                  // PRODUCTION: a real captcha widget supplies the token; this
                  // checkbox is a stand-in until a provider is wired.
                  setCaptchaToken(e.target.checked ? `stub-${Date.now()}` : '')
                }
                className="h-4 w-4"
              />
              I am not a robot
            </label>
          )}

          {error && (
            <p className="text-sm text-red-600">Error: {error}</p>
          )}

          <button
            type="submit"
            disabled={loading || (requireCaptcha && captchaToken.length === 0)}
            className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Generating…' : 'Download Report'}
          </button>
        </form>
      </div>
    </div>
  );
}
