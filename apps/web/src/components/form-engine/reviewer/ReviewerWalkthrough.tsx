'use client';

/**
 * ReviewerWalkthrough — field-by-field form review for non-technical reviewers.
 * Phases: idle → reviewing → done.
 * The reviewer-questions inbox is intentionally deferred (PLAN SD-4, P4).
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { WorkbenchForm, FieldElement, LeafField } from '@ga10/shared';
import {
  listWorkbenchForms,
  updateWorkbenchForm,
  approveWorkbenchForm,
  getWorkbenchForm,
} from '@/lib/api/form-engine';

// ─── Type helpers ─────────────────────────────────────────────────────────────

const STRUCTURAL_TYPES = new Set([
  'begin_group', 'end_group', 'begin_repeat', 'end_repeat',
  'begin_section', 'end_section', 'calculate', 'hidden',
]);

const FRIENDLY_TYPES: Record<string, string> = {
  text: 'Text', integer: 'Number (whole)', decimal: 'Number (decimal)',
  number: 'Number', date: 'Date', time: 'Time', datetime: 'Date and time',
  select_one: 'Single choice', select_multiple: 'Multiple choice',
  note: 'Note / instructions', geopoint: 'Map location', image: 'Photo',
  audio: 'Audio', video: 'Video', file: 'File attachment', barcode: 'Barcode',
  calculate: 'Calculated value', acknowledge: 'Acknowledge',
  range: 'Range / slider', rank: 'Ranking',
};

function friendlyType(type: string): string {
  return FRIENDLY_TYPES[type.split(' ')[0] ?? type] ?? type;
}

function pickLabel(label: LeafField['label'] | undefined, lang: string): string {
  if (!label) return '';
  if (typeof label === 'string') return label;
  const map = label as Record<string, string>;
  return map[lang] ?? map.en ?? Object.values(map)[0] ?? '';
}

function isLeafForReview(el: FieldElement): el is LeafField {
  return !STRUCTURAL_TYPES.has((el as LeafField).type ?? '');
}

// ─── Progress bar ─────────────────────────────────────────────────────────────

function ProgressBar({ value, total }: { value: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((value / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--color-primary)] transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs text-[var(--color-muted)] shrink-0 w-16 text-end">
        {value} / {total}
      </span>
    </div>
  );
}

// ─── Form list (idle phase) ───────────────────────────────────────────────────

interface FormListProps {
  forms: WorkbenchForm[];
  activeLang: string;
  onOpen: (form: WorkbenchForm) => void;
}

function FormList({ forms, activeLang, onOpen }: FormListProps) {
  const t = useTranslations('formEngine.reviewer');

  return (
    <div className="max-w-xl mx-auto pt-8 px-4">
      <h2 className="text-lg font-semibold mb-4">{t('formList')}</h2>
      {forms.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">{t('noForms')}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)] border border-[var(--color-border)] rounded-lg overflow-hidden">
          {forms.map((form) => {
            const approved = !!form.reviewerApprovedAt;
            const title = (() => {
              if (form.titleI18n && typeof form.titleI18n === 'object') {
                const map = form.titleI18n as Record<string, string>;
                return map[activeLang] ?? map.en ?? Object.values(map)[0] ?? form.title;
              }
              return form.title ?? form.fileName;
            })();
            return (
              <li key={form.id}>
                <button
                  type="button"
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[var(--color-hover)] cursor-pointer transition-colors text-start"
                  onClick={() => onOpen(form)}
                >
                  <span className={`pi ${approved ? 'pi-check-circle text-green-500' : 'pi-circle text-[var(--color-muted)]'}`} />
                  <span className="flex-1 text-sm font-medium">{title}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-xs ${
                      approved
                        ? 'bg-green-100 text-green-700'
                        : form.status === 'ready'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {approved ? t('approved') : form.status === 'ready' ? t('inReview') : form.status}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ─── Field card (reviewing phase) ────────────────────────────────────────────

interface FieldCardProps {
  field: LeafField;
  fieldIndex: number;
  totalFields: number;
  confirmedIds: Set<string>;
  activeLang: string;
  allowedTypes: string[];
  onConfirm: () => void;
  onSkip: () => void;
  onMarkNA: () => void;
  onLabelChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onToggleRequired: () => void;
}

function FieldCard({
  field,
  fieldIndex,
  totalFields,
  confirmedIds,
  activeLang,
  allowedTypes,
  onConfirm,
  onSkip,
  onMarkNA,
  onLabelChange,
  onTypeChange,
  onToggleRequired,
}: FieldCardProps) {
  const t = useTranslations('formEngine.reviewer');
  const label = pickLabel(field.label as LeafField['label'] | undefined, activeLang);
  const isConfirmed = field.uid ? confirmedIds.has(field.uid) : false;

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-6 flex flex-col gap-4">
      {/* Progress */}
      <ProgressBar value={fieldIndex} total={totalFields} />

      {/* Field number */}
      <div className="text-xs text-[var(--color-muted)]">
        {t('fieldN', { n: fieldIndex + 1, total: totalFields })}
      </div>

      {/* Label */}
      <div>
        <label className="block text-xs font-semibold text-[var(--color-muted)] mb-1 uppercase tracking-wide">
          {t('fieldLabel')}
        </label>
        <input
          type="text"
          value={label}
          onChange={(e) => onLabelChange(e.target.value)}
          className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-base font-medium bg-[var(--color-surface)]"
          aria-label={t('editLabel')}
        />
      </div>

      {/* Type + required */}
      <div className="flex items-center gap-4">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-[var(--color-muted)] mb-1 uppercase tracking-wide">
            {t('fieldType')}
          </label>
          <select
            value={field.type}
            onChange={(e) => onTypeChange(e.target.value)}
            disabled={isConfirmed}
            className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm bg-[var(--color-surface)] disabled:opacity-50"
            aria-label={t('fieldType')}
          >
            {allowedTypes.map((tp) => (
              <option key={tp} value={tp}>
                {FRIENDLY_TYPES[tp] ?? tp}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 mt-5">
          <input
            type="checkbox"
            id="rv-required"
            checked={!!field.validators?.required}
            onChange={onToggleRequired}
            className="accent-[var(--color-primary)] w-4 h-4"
          />
          <label htmlFor="rv-required" className="text-sm text-[var(--color-muted)]">
            {t('required')}
          </label>
        </div>
      </div>

      {/* Field type display */}
      <div className="text-xs text-[var(--color-muted)]">
        {t('detectedAs')}: <span className="font-medium">{friendlyType(field.type)}</span>
      </div>

      {/* Confirmed badge */}
      {isConfirmed && (
        <div className="flex items-center gap-2 text-green-600 text-sm">
          <span className="pi pi-check-circle" />
          {t('confirmed')}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-3 pt-2 border-t border-[var(--color-border)]">
        <button
          type="button"
          onClick={onConfirm}
          disabled={isConfirmed}
          className="flex-1 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-fg)] py-2.5 text-sm font-semibold disabled:opacity-50 transition-opacity"
        >
          <span className="pi pi-check me-2" />
          {t('confirm')}
        </button>
        <button
          type="button"
          onClick={onMarkNA}
          className="rounded-lg border border-[var(--color-border)] px-3 py-2.5 text-sm hover:bg-[var(--color-hover)]"
        >
          {t('notApplicable')}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="rounded-lg border border-[var(--color-border)] px-3 py-2.5 text-sm hover:bg-[var(--color-hover)]"
        >
          {t('skip')}
        </button>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface ReviewerWalkthroughProps {
  projectLanguages: string[];
  formUid?: string; // optional: pre-select a specific form
}

type Phase = 'idle' | 'reviewing' | 'done';

const ALLOWED_TYPES = [
  'text', 'integer', 'decimal', 'date', 'datetime',
  'select_one', 'select_multiple', 'note', 'image', 'geopoint',
];

export function ReviewerWalkthrough({ projectLanguages, formUid }: ReviewerWalkthroughProps) {
  const t = useTranslations('formEngine.reviewer');
  const qc = useQueryClient();
  const activeLang = projectLanguages[0] ?? 'en';

  // All forms
  const { data: formList = [], isLoading } = useQuery<WorkbenchForm[]>({
    queryKey: ['form-engine', 'workbench-forms'],
    queryFn: () => listWorkbenchForms(),
  });

  // Current form under review (local mutable copy)
  const [phase, setPhase] = useState<Phase>('idle');
  const [currentForm, setCurrentForm] = useState<WorkbenchForm | null>(null);
  const [fieldIndex, setFieldIndex] = useState(0);
  const [confirmedIds, setConfirmedIds] = useState<Set<string>>(new Set());

  // Leaf fields for the current form
  const leafFields = useMemo<LeafField[]>(() => {
    if (!currentForm?.fields) return [];
    return (currentForm.fields as FieldElement[]).filter(isLeafForReview) as LeafField[];
  }, [currentForm]);

  const currentField = leafFields[fieldIndex] ?? null;

  // Auto-open if formUid is given
  useEffect(() => {
    if (formUid && formList.length > 0 && phase === 'idle') {
      const found = formList.find((f) => f.uid === formUid);
      if (found) openForReview(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formUid, formList]);

  const saveMutation = useMutation({
    mutationFn: ({ id, fields }: { id: string; fields: FieldElement[] }) =>
      updateWorkbenchForm(id, { fields }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['form-engine', 'workbench-forms'] }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => approveWorkbenchForm(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['form-engine', 'workbench-forms'] });
      setPhase('done');
    },
  });

  // Save current form fields to the server
  const saveCurrentForm = useCallback(() => {
    if (!currentForm) return;
    saveMutation.mutate({ id: currentForm.id, fields: currentForm.fields as FieldElement[] });
  }, [currentForm, saveMutation]);

  function openForReview(form: WorkbenchForm) {
    const clone = JSON.parse(JSON.stringify(form)) as WorkbenchForm;
    setCurrentForm(clone);
    setFieldIndex(0);
    const pre = new Set<string>();
    (clone.fields as FieldElement[])?.forEach((f) => {
      const lf = f as LeafField & { reviewerConfirmed?: boolean };
      if (lf.reviewerConfirmed && lf.uid) pre.add(lf.uid);
    });
    setConfirmedIds(pre);
    setPhase(clone.reviewerApprovedAt ? 'done' : 'reviewing');
  }

  // --- Field editing helpers (mutate local copy, then save) ---
  const mutateField = useCallback(
    (fn: (fields: FieldElement[]) => void) => {
      if (!currentForm) return;
      const next = JSON.parse(JSON.stringify(currentForm.fields ?? [])) as FieldElement[];
      fn(next);
      setCurrentForm({ ...currentForm, fields: next });
    },
    [currentForm],
  );

  const handleLabelChange = useCallback(
    (value: string) => {
      mutateField((fields) => {
        const lf = fields[leafFields.indexOf(currentField!)] as LeafField;
        if (!lf) return;
        const existing = typeof lf.label === 'object' && lf.label !== null
          ? (lf.label as Record<string, string>)
          : (typeof lf.label === 'string' ? { [activeLang]: lf.label } : {});
        // AI: any allowed because label is stored as I18nMap at runtime even though the type says string
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (lf as any).label = { ...existing, [activeLang]: value };
      });
    },
    [mutateField, leafFields, currentField, activeLang],
  );

  const handleTypeChange = useCallback(
    (value: string) => {
      mutateField((fields) => {
        const lf = fields[leafFields.indexOf(currentField!)] as LeafField;
        if (lf) (lf as LeafField).type = value as LeafField['type'];
      });
    },
    [mutateField, leafFields, currentField],
  );

  const handleToggleRequired = useCallback(() => {
    mutateField((fields) => {
      const lf = fields[leafFields.indexOf(currentField!)] as LeafField;
      if (!lf) return;
      lf.validators = { ...lf.validators, required: !lf.validators?.required };
    });
  }, [mutateField, leafFields, currentField]);

  const handleConfirm = useCallback(async () => {
    if (!currentField) return;
    mutateField((fields) => {
      const lf = fields[leafFields.indexOf(currentField)] as LeafField & { reviewerConfirmed?: boolean };
      if (lf) lf.reviewerConfirmed = true;
    });
    if (currentField.uid) setConfirmedIds((prev) => new Set([...prev, currentField.uid!]));
    saveCurrentForm();
    if (fieldIndex < leafFields.length - 1) setFieldIndex((i) => i + 1);
  }, [currentField, mutateField, leafFields, saveCurrentForm, fieldIndex]);

  const handleMarkNA = useCallback(async () => {
    if (!currentField) return;
    mutateField((fields) => {
      const lf = fields[leafFields.indexOf(currentField)] as LeafField & { reviewerConfirmed?: boolean };
      if (lf) {
        lf.validators = { ...lf.validators, relevant: '0' };
        lf.reviewerConfirmed = true;
      }
    });
    if (currentField.uid) setConfirmedIds((prev) => new Set([...prev, currentField.uid!]));
    saveCurrentForm();
    if (fieldIndex < leafFields.length - 1) setFieldIndex((i) => i + 1);
  }, [currentField, mutateField, leafFields, saveCurrentForm, fieldIndex]);

  const handleSkip = () => {
    if (fieldIndex < leafFields.length - 1) setFieldIndex((i) => i + 1);
  };

  const handleApprove = async () => {
    if (!currentForm) return;
    saveCurrentForm();
    approveMutation.mutate(currentForm.id);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-[var(--color-muted)]">
        {t('loading')}
      </div>
    );
  }

  // ─── IDLE: form list ──────────────────────────────────────────────────────
  if (phase === 'idle') {
    return (
      <FormList
        forms={[...formList].sort((a, b) => {
          const aa = a.reviewerApprovedAt ? 1 : 0;
          const bb = b.reviewerApprovedAt ? 1 : 0;
          return aa !== bb ? aa - bb : (a.title ?? '').localeCompare(b.title ?? '');
        })}
        activeLang={activeLang}
        onOpen={openForReview}
      />
    );
  }

  // ─── DONE ─────────────────────────────────────────────────────────────────
  if (phase === 'done') {
    return (
      <div className="max-w-md mx-auto pt-16 px-4 text-center flex flex-col items-center gap-6">
        <span className="pi pi-check-circle text-5xl text-green-500" />
        <h2 className="text-xl font-semibold">{t('approvedTitle')}</h2>
        <p className="text-sm text-[var(--color-muted)]">{t('approvedDesc')}</p>
        <button
          type="button"
          onClick={() => setPhase('idle')}
          className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm hover:bg-[var(--color-hover)]"
        >
          {t('backToList')}
        </button>
      </div>
    );
  }

  // ─── REVIEWING ────────────────────────────────────────────────────────────
  return (
    <div className="max-w-xl mx-auto px-4 pt-4 pb-8 flex flex-col gap-6">
      {/* Back */}
      <button
        type="button"
        onClick={() => setPhase('idle')}
        className="self-start flex items-center gap-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)]"
      >
        <span className="pi pi-angle-left" />
        {t('backToList')}
      </button>

      {/* Title */}
      <div>
        <h2 className="text-base font-semibold">
          {currentForm?.title ?? t('untitledForm')}
        </h2>
        <p className="text-xs text-[var(--color-muted)] mt-0.5">
          {t('confirmEachField')}
        </p>
      </div>

      {/* Overall progress */}
      <ProgressBar value={confirmedIds.size} total={leafFields.length} />

      {/* Navigation buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFieldIndex((i) => Math.max(0, i - 1))}
          disabled={fieldIndex === 0}
          className="rounded border border-[var(--color-border)] px-2 py-1 text-xs disabled:opacity-40 hover:bg-[var(--color-hover)]"
        >
          <span className="pi pi-angle-left" />
        </button>
        <span className="text-xs text-[var(--color-muted)] flex-1 text-center">
          {fieldIndex + 1} / {leafFields.length}
        </span>
        <button
          type="button"
          onClick={() => setFieldIndex((i) => Math.min(leafFields.length - 1, i + 1))}
          disabled={fieldIndex === leafFields.length - 1}
          className="rounded border border-[var(--color-border)] px-2 py-1 text-xs disabled:opacity-40 hover:bg-[var(--color-hover)]"
        >
          <span className="pi pi-angle-right" />
        </button>
      </div>

      {/* Field card */}
      {currentField ? (
        <FieldCard
          field={currentField}
          fieldIndex={fieldIndex}
          totalFields={leafFields.length}
          confirmedIds={confirmedIds}
          activeLang={activeLang}
          allowedTypes={ALLOWED_TYPES}
          onConfirm={handleConfirm}
          onSkip={handleSkip}
          onMarkNA={handleMarkNA}
          onLabelChange={handleLabelChange}
          onTypeChange={handleTypeChange}
          onToggleRequired={handleToggleRequired}
        />
      ) : (
        <p className="text-sm text-[var(--color-muted)] text-center">{t('noFields')}</p>
      )}

      {/* Approve entire form */}
      {confirmedIds.size === leafFields.length && leafFields.length > 0 && (
        <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-4 flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-medium text-green-700">{t('allFieldsConfirmed')}</p>
          <button
            type="button"
            onClick={handleApprove}
            disabled={approveMutation.isPending}
            className="rounded-lg bg-green-600 text-white px-6 py-2.5 text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
          >
            {t('approveForm')}
          </button>
        </div>
      )}

      {/* Deferred (PLAN §6 P4, SD-4): the reviewer-questions inbox */}
      {/* (flag-for-admin, open-questions list) is intentionally out of scope. */}
    </div>
  );
}
