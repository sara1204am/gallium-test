'use client';

// Form Engine — Services / Assign-forms dialog (spec §8).
//
// Modal opened from the ServiceFormMatrix. Lists the assignable workbench forms
// (only `ready`/`approved` — the parent has already filtered) as a checkbox list,
// pre-checked with the service's current assignment. Cancel / Assign. On Assign it
// emits the full selected id set; the parent persists via `useSetServiceForms`
// (full-replace semantics).

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import type { WorkbenchForm } from '@ga10/shared';
import { StatusBadge } from '../ui/StatusBadge';

export interface AssignFormsDialogProps {
  open: boolean;
  /** Assignable forms (already filtered to ready/approved). */
  forms: WorkbenchForm[];
  /** Currently-assigned form ids — seeds the initial checkbox state. */
  assignedIds: string[];
  saving?: boolean;
  onClose: () => void;
  onAssign: (formIds: string[]) => void;
}

export function AssignFormsDialog({
  open,
  forms,
  assignedIds,
  saving,
  onClose,
  onAssign,
}: AssignFormsDialogProps) {
  const t = useTranslations('formEngine.services');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) setSelected(new Set(assignedIds));
  }, [open, assignedIds]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const footer = (
    <div>
      <Button
        label={t('cancel')}
        icon="pi pi-times"
        text
        onClick={onClose}
        disabled={saving}
      />
      <Button
        label={t('assignAction')}
        icon="pi pi-check"
        loading={saving}
        onClick={() => onAssign([...selected])}
      />
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={t('assignDialogTitle')}
      style={{ width: 560, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <p className="fe-svc-assign-subtitle">{t('assignDialogSubtitle')}</p>

      {forms.length === 0 ? (
        <p className="fe-svc-assign-empty">{t('assignEmpty')}</p>
      ) : (
        <ul className="fe-svc-assign-list">
          {forms.map((form) => {
            const checked = selected.has(form.id);
            const inputId = `fe-svc-assign-${form.id}`;
            return (
              <li key={form.id} className="fe-svc-assign-item">
                <Checkbox
                  inputId={inputId}
                  checked={checked}
                  onChange={() => toggle(form.id)}
                />
                <label htmlFor={inputId} className="fe-svc-assign-label">
                  <span className="fe-svc-assign-name">
                    {form.title || t('untitledForm')}
                  </span>
                  <StatusBadge status={form.status} />
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
