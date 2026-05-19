'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { WorkbenchForm, FormEngineService } from '@ga10/shared';

interface Props {
  service: FormEngineService;
  allForms: WorkbenchForm[];
  assignedFormIds: string[];
  activeLang: string;
  onAssignForms: (formIds: string[]) => Promise<void>;
  onUnassignForm: (formId: string) => Promise<void>;
}

function formTitle(form: WorkbenchForm, lang: string): string {
  if (form.titleI18n && typeof form.titleI18n === 'object') {
    const map = form.titleI18n as Record<string, string>;
    const hit = map[lang] ?? map.en ?? Object.values(map)[0];
    if (hit) return hit;
  }
  return form.title ?? form.fileName ?? String(form.id);
}

function statusBadge(status: WorkbenchForm['status']): { cls: string; label: string } {
  switch (status) {
    case 'ready': return { cls: 'bg-green-100 text-green-700', label: 'Ready' };
    case 'approved': return { cls: 'bg-blue-100 text-blue-700', label: 'Approved' };
    case 'uploaded': return { cls: 'bg-yellow-100 text-yellow-700', label: 'Uploaded' };
    case 'analyzing': return { cls: 'bg-orange-100 text-orange-700', label: 'Analyzing' };
    default: return { cls: 'bg-gray-100 text-gray-500', label: status };
  }
}

export function ServiceFormMatrix({
  service,
  allForms,
  assignedFormIds,
  activeLang,
  onAssignForms,
  onUnassignForm,
}: Props) {
  const t = useTranslations('formEngine.services');
  const [pickOpen, setPickOpen] = useState(false);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const assignedSet = new Set(assignedFormIds);
  const assignedForms = allForms.filter((f) => assignedSet.has(f.id));
  const availableForms = allForms.filter(
    (f) => !assignedSet.has(f.id) && (f.status === 'ready' || f.status === 'approved'),
  );

  const openPicker = () => {
    setPendingIds([]);
    setPickOpen(true);
  };

  const handleSaveAssignment = async () => {
    if (pendingIds.length === 0) return;
    setIsSaving(true);
    try {
      await onAssignForms([...assignedFormIds, ...pendingIds]);
      setPickOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnassign = async (formId: string) => {
    if (!confirm(t('unassignFormConfirm'))) return;
    await onUnassignForm(formId);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{t('assignedForms')}</h3>
        <span className="rounded-full bg-[var(--color-muted-bg)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          {assignedForms.length}
        </span>
        <button
          type="button"
          onClick={openPicker}
          className="ms-auto flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-xs hover:bg-[var(--color-hover)]"
        >
          <span className="pi pi-plus text-[10px]" />
          {t('assignForms')}
        </button>
      </div>

      {/* Assigned list */}
      {assignedForms.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">{t('noFormsAssigned')}</p>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-[var(--color-border)]">
              <th className="text-start text-xs font-semibold text-[var(--color-muted)] py-2 pe-4">
                {t('formName')}
              </th>
              <th className="text-start text-xs font-semibold text-[var(--color-muted)] py-2">
                {t('status')}
              </th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {assignedForms.map((form) => {
              const badge = statusBadge(form.status);
              return (
                <tr key={form.id} className="group">
                  <td className="py-2 pe-4 font-medium">
                    {formTitle(form, activeLang)}
                  </td>
                  <td className="py-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </td>
                  <td className="py-2 text-end">
                    <button
                      type="button"
                      onClick={() => handleUnassign(form.id)}
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-red-500 hover:bg-red-50 transition-opacity"
                      aria-label={t('unassignForm')}
                    >
                      <span className="pi pi-times text-[10px]" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {/* Form picker modal */}
      {pickOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          role="dialog"
          aria-modal
          aria-label={t('assignForms')}
        >
          <div className="bg-[var(--color-surface)] rounded-lg shadow-xl w-full max-w-md p-6 flex flex-col gap-4">
            <h2 className="font-semibold text-base">{t('assignForms')}</h2>
            {availableForms.length === 0 ? (
              <p className="text-sm text-[var(--color-muted)]">{t('noFormsAvailable')}</p>
            ) : (
              <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded">
                {availableForms.map((form) => {
                  const checked = pendingIds.includes(form.id);
                  return (
                    <li key={form.id} className="px-3 py-2 flex items-center gap-2 hover:bg-[var(--color-hover)]">
                      <input
                        type="checkbox"
                        id={`pick-${form.id}`}
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setPendingIds((p) => [...p, form.id]);
                          else setPendingIds((p) => p.filter((id) => id !== form.id));
                        }}
                        className="accent-[var(--color-primary)]"
                      />
                      <label htmlFor={`pick-${form.id}`} className="flex-1 text-sm cursor-pointer">
                        {formTitle(form, activeLang)}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPickOpen(false)}
                className="rounded px-4 py-2 text-sm border border-[var(--color-border)] hover:bg-[var(--color-hover)]"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={handleSaveAssignment}
                disabled={pendingIds.length === 0 || isSaving}
                className="rounded px-4 py-2 text-sm bg-[var(--color-primary)] text-[var(--color-primary-fg)] font-medium disabled:opacity-50"
              >
                {t('assign')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
