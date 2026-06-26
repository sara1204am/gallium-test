'use client';

// Form Engine — ResponsesBrowser.
//
// Admin browser for a workbench form's submitted responses. Data is loaded via
// TanStack Query (no raw `fetch`, no `refreshTick` re-render hack): amending a
// response invalidates the amendment-timeline query so it refetches on its own.

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { ROLES, isSuperAdmin } from '@ga10/shared';
import { listFormResponses } from '@/lib/api/form-engine';
import { useWorkbenchForm } from '../hooks/useFormEngine';
import { useSession } from '@/hooks/useSession';
import { ExportButton } from './ExportButton';
import { AmendButton } from './AmendButton';
import { AmendmentTimeline } from './AmendmentTimeline';
import { ResponseDetailButton } from './ResponseDetail';
import type { FormFieldMeta } from './AmendButton';

export interface ResponsesBrowserProps {
  formId: string;
}

export function ResponsesBrowser({ formId }: ResponsesBrowserProps) {
  const t = useTranslations('formEngine.responses');
  const { user } = useSession();
  const roles = user?.roles ?? [];
  const isAdmin = roles.includes(ROLES.ADMIN) || isSuperAdmin(roles);

  // Show the form's friendly name as the heading (not the raw workbench id).
  const formQuery = useWorkbenchForm(formId);
  const formTitle = formQuery.data?.title;

  const responsesQuery = useQuery({
    queryKey: ['form-engine', 'responses', formId],
    queryFn: () => listFormResponses(formId),
  });

  const rows = responsesQuery.data?.items ?? [];
  // The list endpoint decorates rows with values only; field metadata is not
  // surfaced here, so the amend dialog derives its inputs from the value keys.
  const fieldsFromValues = (values: Record<string, unknown>): FormFieldMeta[] =>
    Object.keys(values).map((name) => ({ name, type: 'text' }));

  return (
    <div className="fe-responses-browser">
      <header className="fe-responses-header">
        <h2 className="fe-responses-title">{formTitle || t('title')}</h2>
        <p className="fe-responses-subtitle fe-mono">{formId}</p>
      </header>

      <div className="fe-responses-toolbar">
        <ExportButton formId={formId} />
      </div>

      {responsesQuery.isPending ? (
        <div className="fe-responses-loading">
          <ProgressSpinner style={{ width: 32, height: 32 }} />
          <span className="ml-2 text-color-secondary">{t('loading')}</span>
        </div>
      ) : responsesQuery.isError ? (
        <Message
          severity="error"
          text={t('loadError')}
          className="w-full fe-responses-error"
        />
      ) : rows.length === 0 ? (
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
            {rows.map((row) => (
              <Fragment key={row.id}>
                <tr>
                  <td className="fe-mono">{row.id}</td>
                  <td>{new Date(row.submittedAt).toLocaleString()}</td>
                  <td>{row.status}</td>
                  <td className="fe-responses-row-actions">
                    <ResponseDetailButton formId={formId} values={row.values} />
                    <AmendButton
                      responseId={row.id}
                      formFields={fieldsFromValues(row.values)}
                      currentValues={row.values}
                      isAdmin={isAdmin}
                    />
                  </td>
                </tr>
                <tr>
                  <td colSpan={4}>
                    <AmendmentTimeline responseId={row.id} />
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
