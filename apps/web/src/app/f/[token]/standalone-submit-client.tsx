'use client';

// Public token-gated form fill. Bootstraps the schema from
// `GET /api/forms/public/[token]` (anonymous, no cookies), renders with the
// shared Ga10FormsRenderer, and submits via `POST /api/forms/public/[token]`.
//
// Phase 7a wires the runtime fill flow against the public token surface
// (getStandaloneByToken / submitStandalone). The standalone-forms *authoring*
// surface (AI form-from-description, placements, token issuing, portal listing)
// is TODO(Phase 7b).

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FormField } from '@ga10/shared';
import { Ga10FormsRenderer } from '@/components/forms';

interface FormSchema {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  version: number;
  fields: FormField[];
}

interface BootstrapResponse {
  formDefinition: FormSchema;
  standalone: { id: string; name: string; description: string | null };
  expiresAt: string;
}

interface Props {
  token: string;
}

export function StandaloneSubmitClient({ token }: Props) {
  const t = useTranslations('accessPages');
  const [state, setState] = useState<BootstrapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ responseId: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/forms/public/${encodeURIComponent(token)}`, {
        credentials: 'omit',
      });
      if (cancelled) return;
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error?.code ?? `http_${res.status}`);
        return;
      }
      setState((await res.json()) as BootstrapResponse);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onSubmit = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/forms/public/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ values }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error?.code ?? `http_${res.status}`);
        return;
      }
      const body = (await res.json()) as { responseId: string };
      setSubmitted(body);
    } finally {
      setSubmitting(false);
    }
  };

  if (error) {
    return (
      <div>
        <h1>{t('publicForm.unavailableTitle')}</h1>
        <p>{t('publicForm.unavailableBody')}</p>
        <p style={{ color: 'var(--color-muted)', fontSize: 12 }}>
          {t('publicForm.errorCode', { code: error })}
        </p>
      </div>
    );
  }
  if (!state) return <p>{t('publicForm.loading')}</p>;
  if (submitted) {
    return (
      <div>
        <h1>{t('publicForm.thankYouTitle')}</h1>
        <p>{t('publicForm.thankYouBody')}</p>
        <p style={{ color: 'var(--color-muted)', fontSize: 12 }}>
          {t('publicForm.responseRef', { id: submitted.responseId })}
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1>{state.formDefinition.name}</h1>
      {state.formDefinition.description && <p>{state.formDefinition.description}</p>}
      <p style={{ color: 'var(--color-muted)', fontSize: 12 }}>
        {t('publicForm.validUntil', {
          date: new Date(state.expiresAt).toLocaleString(),
        })}
      </p>
      <Ga10FormsRenderer
        fields={state.formDefinition.fields}
        onSubmit={onSubmit}
        submitting={submitting}
        submitLabel={t('publicForm.submitLabel')}
        enableAiSuggest={false}
        dynamicEnabled={false}
      />
    </div>
  );
}
