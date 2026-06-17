'use client';

// Form Engine — AmendmentTimeline.
//
// Loads the amendment audit trail (GET /responses/[responseId]/amendments) via
// TanStack Query and renders a PrimeReact Timeline in version order (ASC from
// the API). Each entry is expandable: click to see before/after field values.
// The query key is shared with AmendDialog's mutation, which invalidates it on a
// successful amendment so the timeline refetches with no manual re-render hack.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Timeline } from 'primereact/timeline';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import type { ResponseAmendment } from '@/lib/api/form-engine';
import { listResponseAmendments } from '@/lib/api/form-engine';

export interface AmendmentTimelineProps {
  responseId: string;
}

/** Query key for a response's amendment trail — shared with AmendDialog. */
export function amendmentsQueryKey(responseId: string): readonly unknown[] {
  return ['form-engine', 'amendments', responseId];
}

export function AmendmentTimeline({ responseId }: AmendmentTimelineProps) {
  const t = useTranslations('formEngine.amendments');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: amendmentsQueryKey(responseId),
    queryFn: () => listResponseAmendments(responseId),
  });

  if (query.isPending) {
    return <ProgressSpinner style={{ width: 24, height: 24 }} />;
  }
  if (query.isError) {
    const message =
      query.error instanceof Error ? query.error.message : t('loadError');
    return <Message severity="error" text={message} />;
  }

  const amendments = query.data.amendments;
  if (amendments.length === 0) {
    return (
      <p className="fe-amendment-empty text-sm text-color-secondary">
        {t('noHistory')}
      </p>
    );
  }

  return (
    <Timeline
      value={amendments}
      marker={(item: ResponseAmendment) => (
        <Tag value={`v${item.version}`} severity="info" />
      )}
      content={(item: ResponseAmendment) => {
        const isExpanded = expandedId === item.id;
        return (
          <div className="fe-amendment-entry">
            {/* Header row */}
            <button
              type="button"
              className="fe-amendment-entry-header p-button-text"
              onClick={() => setExpandedId(isExpanded ? null : item.id)}
              aria-expanded={isExpanded}
            >
              <span className="fe-amendment-version font-semibold">
                {t('version', { version: item.version })}
              </span>
              {item.changedFields.length > 0 && (
                <span className="fe-amendment-fields text-sm text-color-secondary ml-2">
                  {t('changedFields', { fields: item.changedFields.join(', ') })}
                </span>
              )}
              <span className="fe-amendment-meta text-xs text-color-secondary ml-2">
                {item.reason && <span className="fe-amendment-reason">— {item.reason} — </span>}
                {t('amendedBy', { user: item.amendedBy })}
                {' '}
                {t('amendedAt', { date: new Date(item.amendedAt).toLocaleString() })}
              </span>
              <i className={`pi ${isExpanded ? 'pi-chevron-up' : 'pi-chevron-down'} ml-2`} aria-hidden />
            </button>

            {/* Before / after values */}
            {isExpanded && (
              <Panel className="fe-amendment-detail mt-2">
                <table className="fe-amendment-table w-full text-sm">
                  <thead>
                    <tr>
                      <th className="text-left pb-1">{t('fieldColumn')}</th>
                      <th className="text-left pb-1">{t('beforeColumn')}</th>
                      <th className="text-left pb-1">{t('afterColumn')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.changedFields.map((field) => (
                      <tr key={field}>
                        <td className="fe-mono pr-3">{field}</td>
                        <td className="pr-3 text-color-secondary">
                          {item.previousValues[field] != null
                            ? JSON.stringify(item.previousValues[field])
                            : '—'}
                        </td>
                        <td>
                          {item.newValues[field] != null
                            ? JSON.stringify(item.newValues[field])
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            )}
          </div>
        );
      }}
    />
  );
}
