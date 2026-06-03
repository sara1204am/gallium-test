'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ROLES, isSuperAdmin } from '@ga10/shared';
import { ExportButton } from './ExportButton';
import { AmendButton } from './AmendButton';
import { AmendmentTimeline } from './AmendmentTimeline';

interface FormResponse {
  id: string;
  formDefinitionId?: string;
  submittedAt: string;
  status: string;
  values?: Record<string, unknown>;
  fields?: Array<{ name: string; type: string; label?: string }>;
}

export interface ResponsesBrowserProps {
  formId: string;
}

export function ResponsesBrowser({ formId }: ResponsesBrowserProps) {
  const t = useTranslations('formEngine.responses');
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    void fetch(`/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/responses`)
      .then(r => r.ok ? r.json() as Promise<FormResponse[]> : [])
      .then(data => setResponses(Array.isArray(data) ? data : []))
      .catch(() => {/* silently ignore */});

    void fetch('/api/auth/me')
      .then(r => r.ok ? r.json() as Promise<{ user: { roles: string[] } }> : null)
      .then(data => {
        if (!data?.user) return;
        const roles: string[] = data.user.roles ?? [];
        setIsAdmin(roles.includes(ROLES.ADMIN) || isSuperAdmin(roles));
      })
      .catch(() => {/* silently ignore */});
  }, [formId]);

  return (
    <div className="fe-responses-browser">
      <div className="fe-responses-toolbar">
        <ExportButton formId={formId} />
      </div>

      {responses.length === 0 ? (
        <div className="fe-responses-empty">
          <p className="fe-responses-empty-title">{t('emptyTitle')}</p>
          <p className="fe-responses-empty-desc">{t('emptyDesc')}</p>
        </div>
      ) : (
        <table className="fe-responses-table">
          <thead>
            <tr>
              <th>{t('id')}</th>
              <th>{t('submittedAt')}</th>
              <th>{t('status')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {responses.map((row) => (
              <>
                <tr key={row.id}>
                  <td className="fe-mono">{row.id}</td>
                  <td>{new Date(row.submittedAt).toLocaleString()}</td>
                  <td>{row.status}</td>
                  <td>
                    <AmendButton
                      responseId={row.id}
                      formFields={row.fields ?? []}
                      currentValues={row.values ?? {}}
                      isAdmin={isAdmin}
                      onAmended={() => setRefreshTick(n => n + 1)}
                    />
                  </td>
                </tr>
                <tr key={`${row.id}-timeline`}>
                  <td colSpan={4}>
                    <AmendmentTimeline responseId={row.id} key={`${row.id}-${refreshTick}`} />
                  </td>
                </tr>
              </>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
