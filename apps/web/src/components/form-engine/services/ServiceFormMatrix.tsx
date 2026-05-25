'use client';

// Form Engine — ServiceFormMatrix (spec §8, right column).
//
// The detail pane for a selected service: a toolbar (the service name + branding,
// Edit / Delete), then the "Assigned forms" section — a header with the count + an
// "Assign forms" button, and a table of the assigned forms (Form name + Status
// badge + an unassign × that appears on hover and asks for confirmation).
//
// Pure presentation: the parent owns the service, resolves the assigned forms from
// `useWorkbenchForms`, and supplies the assignable list. This component emits
// edit / delete / assign / unassign intents.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { FormEngineService, WorkbenchForm } from '@ga10/shared';
import { StatusBadge } from '../ui/StatusBadge';
import { DEFAULT_COLOR } from './ServiceDialog';

export interface ServiceFormMatrixProps {
  service: FormEngineService;
  /** The resolved assigned forms (in display order). */
  assignedForms: WorkbenchForm[];
  onEdit: () => void;
  onDelete: () => void;
  onOpenAssign: () => void;
  onUnassign: (form: WorkbenchForm) => void;
}

export function ServiceFormMatrix({
  service,
  assignedForms,
  onEdit,
  onDelete,
  onOpenAssign,
  onUnassign,
}: ServiceFormMatrixProps) {
  const t = useTranslations('formEngine.services');

  return (
    <div className="fe-svc-detail">
      <div className="fe-svc-detail-toolbar">
        <div className="fe-svc-detail-heading">
          <span
            className="fe-svc-detail-dot"
            aria-hidden
            style={{ background: service.color ?? DEFAULT_COLOR }}
          />
          <h2 className="fe-svc-detail-title">{service.name}</h2>
          {service.isDefault && (
            <span className="fe-svc-row-default">{t('defaultBadge')}</span>
          )}
        </div>
        <div className="fe-svc-detail-actions">
          <Button
            icon="pi pi-pencil"
            label={t('editService')}
            text
            onClick={onEdit}
          />
          <Button
            icon="pi pi-trash"
            label={t('deleteService')}
            text
            severity="danger"
            onClick={onDelete}
          />
        </div>
      </div>

      {service.description && (
        <p className="fe-svc-detail-desc">{service.description}</p>
      )}

      <div className="fe-svc-assigned-head">
        <h3 className="fe-svc-assigned-title">
          {t('assignedForms')}
          <span className="fe-svc-assigned-count">
            {t('assignedCount', { count: assignedForms.length })}
          </span>
        </h3>
        <Button
          icon="pi pi-plus"
          label={t('assignForms')}
          onClick={onOpenAssign}
        />
      </div>

      {assignedForms.length === 0 ? (
        <p className="fe-svc-assigned-empty">{t('assignedEmpty')}</p>
      ) : (
        <table className="fe-svc-table">
          <thead>
            <tr className="fe-svc-table-row is-head">
              <th className="fe-svc-col-name">{t('colForm')}</th>
              <th className="fe-svc-col-status">{t('colStatus')}</th>
              <th className="fe-svc-col-actions" aria-hidden />
            </tr>
          </thead>
          <tbody>
            {assignedForms.map((form) => (
              <tr key={form.id} className="fe-svc-table-row">
                <td className="fe-svc-col-name" title={form.title}>
                  {form.title || t('untitledForm')}
                </td>
                <td className="fe-svc-col-status">
                  <StatusBadge status={form.status} />
                </td>
                <td className="fe-svc-col-actions">
                  <Button
                    className="fe-svc-unassign-btn"
                    icon="pi pi-times"
                    rounded
                    text
                    severity="danger"
                    aria-label={t('unassign')}
                    onClick={() => onUnassign(form)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
