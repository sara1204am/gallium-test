'use client';

// Form Engine — AmendmentTimeline.
//
// Fetches GET /api/form-engine/responses/[responseId]/amendments and renders
// a PrimeReact Timeline of all amendments in version order (ASC from API).
// Each entry is expandable: click to see before/after field values.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Timeline } from 'primereact/timeline';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';

interface Amendment {
  id: string;
  version: number;
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  changedFields: string[];
  amendedBy: string;
  reason: string | null;
  amendedAt: string;
}

export interface AmendmentTimelineProps {
  responseId: string;
}

export function AmendmentTimeline({ responseId }: AmendmentTimelineProps) {
  const t = useTranslations('formEngine.amendments');
  const [amendments, setAmendments] = useState<Amendment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/form-engine/responses/${responseId}/amendments`, {
      credentials: 'same-origin',
    })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ amendments: Amendment[] }>;
      })
      .then((data) => {
        if (!cancelled) setAmendments(data.amendments ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'error');
      });
    return () => { cancelled = true; };
  }, [responseId]);

  if (amendments === null && !error) {
    return <ProgressSpinner style={{ width: 24, height: 24 }} />;
  }
  if (error) {
    return <Message severity="error" text={error} />;
  }
  if (amendments!.length === 0) {
    return (
      <p className="fe-amendment-empty text-sm text-color-secondary">
        {t('noHistory')}
      </p>
    );
  }

  return (
    <Timeline
      value={amendments ?? []}
      marker={(item: Amendment) => (
        <Tag value={`v${item.version}`} severity="info" />
      )}
      content={(item: Amendment) => {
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
                      <th className="text-left pb-1">Field</th>
                      <th className="text-left pb-1">Before</th>
                      <th className="text-left pb-1">After</th>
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
