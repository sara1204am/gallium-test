'use client';

// Form Engine — Reviewer mode screen (spec §9).
//
// Guided, field-by-field review of an AI-extracted schema. A reviewer walks each
// leaf field (section sentinels are skipped), corrects its label / friendly type
// / required flag, and Confirms / marks N/A / Skips it. Once every field has been
// acted on, a Finish action stamps the form approved (`useApproveWorkbenchForm`).
//
// uid → form resolution (IMPORTANT — there is NO by-uid endpoint):
//   1. `useWorkbenchForms()` lists every workbench form;
//   2. find the row whose `uid === formUid` (fall back to `id === formUid`);
//   3. fetch the full form (incl. `schema`) via `useWorkbenchForm(resolvedId)`.
//   If neither matches once the list has loaded → a not-found state.
//
// Persistence: label / type / required edits mutate an in-memory copy of the
// schema, then debounce-autosave the FULL `schema` array via
// `useAutosaveWorkbenchForm` (the same schema-autosave path the editor uses —
// the handler persists only the keys in the body, so sending `{ schema }` is a
// targeted label/type/required save). Review state (confirmed / na / skipped) is
// LOCAL to this session — it drives progress + the Finish gate, not the wire.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import { Toast } from 'primereact/toast';
import {
  isLeafField,
  type FieldElement,
  type LeafField,
} from '@ga10/shared';
import {
  useApproveWorkbenchForm,
  useAutosaveWorkbenchForm,
  useWorkbenchForm,
  useWorkbenchForms,
} from '../hooks/useFormEngine';
import { ReviewerFieldCard } from './ReviewerFieldCard';
import './reviewer.css';

/** Per-field review state — local to the session (not persisted). */
type ReviewState = 'pending' | 'confirmed' | 'na' | 'skipped';

const WORKBENCH_HREF = '/admin/form-engine/workbench';
const AUTOSAVE_DELAY = 600;

export interface ReviewerProps {
  /** The 8-hex stable `uid` from the route param. */
  formUid: string;
}

export function Reviewer({ formUid }: ReviewerProps) {
  const t = useTranslations('formEngine.reviewer');
  const toastRef = useRef<Toast>(null);

  // ── Resolve uid → workbench-form id via the list (no by-uid endpoint). ──────
  const formsQuery = useWorkbenchForms();
  const resolvedId = useMemo(() => {
    const rows = formsQuery.data ?? [];
    const byUid = rows.find((f) => f.uid === formUid);
    if (byUid) return byUid.id;
    const byId = rows.find((f) => f.id === formUid);
    return byId?.id ?? null;
  }, [formsQuery.data, formUid]);

  // Full form (incl. `schema`) once resolved.
  const formQuery = useWorkbenchForm(resolvedId);
  const form = formQuery.data;

  const autosave = useAutosaveWorkbenchForm();
  const approve = useApproveWorkbenchForm();

  // ── Local schema copy (the autosave source of truth while reviewing). ───────
  const [schema, setSchema] = useState<FieldElement[] | null>(null);

  // Seed / re-seed the local schema whenever a freshly-loaded form arrives.
  useEffect(() => {
    if (form) setSchema(form.schema);
  }, [form]);

  // Indices (into `schema`) of the leaf fields under review — sections skipped.
  const leafIndices = useMemo(() => {
    if (!schema) return [];
    return schema.reduce<number[]>((acc, el, i) => {
      if (isLeafField(el)) acc.push(i);
      return acc;
    }, []);
  }, [schema]);

  const total = leafIndices.length;

  // ── Navigation + per-field review state. ────────────────────────────────────
  const [cursor, setCursor] = useState(0);
  const [reviewStates, setReviewStates] = useState<Record<number, ReviewState>>(
    {},
  );

  // Reset cursor/state when switching to a different form.
  useEffect(() => {
    setCursor(0);
    setReviewStates({});
  }, [resolvedId]);

  const clampedCursor = total > 0 ? Math.min(cursor, total - 1) : 0;
  const currentSchemaIndex = leafIndices[clampedCursor];
  const currentField =
    schema && currentSchemaIndex != null
      ? (schema[currentSchemaIndex] as LeafField)
      : null;

  const reviewedCount = useMemo(
    () =>
      leafIndices.reduce(
        (n, _idx, i) => (reviewStates[i] && reviewStates[i] !== 'pending' ? n + 1 : n),
        0,
      ),
    [leafIndices, reviewStates],
  );

  const progressPct = total > 0 ? Math.round((reviewedCount / total) * 100) : 0;
  const allReviewed = total > 0 && reviewedCount === total;
  const currentReviewState: ReviewState =
    reviewStates[clampedCursor] ?? 'pending';

  // ── Debounced autosave of the full schema. ──────────────────────────────────
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleSave = useCallback(
    (nextSchema: FieldElement[]) => {
      if (!resolvedId) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        autosave.mutate(
          { formId: resolvedId, input: { schema: nextSchema } },
          {
            onError: () =>
              toastRef.current?.show({
                severity: 'error',
                detail: t('saveError'),
                life: 4000,
              }),
          },
        );
      }, AUTOSAVE_DELAY);
    },
    [autosave, resolvedId, t],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  // ── Field mutators (label / friendly-type / required) ───────────────────────
  const mutateCurrentField = useCallback(
    (next: LeafField) => {
      setSchema((prev) => {
        if (!prev || currentSchemaIndex == null) return prev;
        const copy = prev.slice();
        copy[currentSchemaIndex] = next;
        scheduleSave(copy);
        return copy;
      });
    },
    [currentSchemaIndex, scheduleSave],
  );

  const handleChangeLabel = useCallback(
    (label: string) => {
      if (!currentField) return;
      mutateCurrentField({ ...currentField, label });
    },
    [currentField, mutateCurrentField],
  );

  // ── Navigation ──────────────────────────────────────────────────────────────
  const goPrev = useCallback(() => setCursor((c) => Math.max(0, c - 1)), []);
  const goNext = useCallback(
    () => setCursor((c) => Math.min(total - 1, c + 1)),
    [total],
  );

  const setStateAndAdvance = useCallback(
    (state: ReviewState) => {
      setReviewStates((prev) => ({ ...prev, [clampedCursor]: state }));
      if (clampedCursor < total - 1) setCursor(clampedCursor + 1);
    },
    [clampedCursor, total],
  );

  const handleFinish = useCallback(() => {
    if (!resolvedId) return;
    approve.mutate(resolvedId, {
      onSuccess: () =>
        toastRef.current?.show({
          severity: 'success',
          detail: t('finishSuccess'),
          life: 3000,
        }),
      onError: () =>
        toastRef.current?.show({
          severity: 'error',
          detail: t('finishError'),
          life: 4000,
        }),
    });
  }, [approve, resolvedId, t]);

  // ── Render states ───────────────────────────────────────────────────────────
  const backButton = (
    <Link href={WORKBENCH_HREF} className="fe-rev-back">
      <i className="pi pi-arrow-left" aria-hidden />
      {t('backToList')}
    </Link>
  );

  // Loading: list still resolving, or a resolved form still fetching.
  if (formsQuery.isLoading || (resolvedId && formQuery.isLoading)) {
    return (
      <div className="fe-rev">
        {backButton}
        <div className="fe-rev-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      </div>
    );
  }

  // Not found: the list loaded but no row matched the uid/id.
  if (!resolvedId || formsQuery.isError || formQuery.isError || !form) {
    return (
      <div className="fe-rev">
        {backButton}
        <div className="fe-rev-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('notFound')}
        </div>
      </div>
    );
  }

  return (
    <div className="fe-rev">
      <Toast ref={toastRef} position="top-right" />

      {backButton}

      <header className="fe-rev-header">
        <h2 className="fe-rev-title">{form.title}</h2>
        <p className="fe-rev-subtitle">{t('intro')}</p>
      </header>

      <div className="fe-rev-progress">
        <ProgressBar
          value={progressPct}
          showValue={false}
          className="fe-rev-progressbar"
          aria-label={t('progressAria')}
        />
        <span className="fe-rev-progress-counter">
          {t('progressCounter', { reviewed: reviewedCount, total })}
        </span>
      </div>

      {total === 0 ? (
        <div className="fe-rev-state" role="status">
          <i className="pi pi-inbox" aria-hidden />
          {t('noFields')}
        </div>
      ) : (
        <>
          <nav className="fe-rev-nav" aria-label={t('navAria')}>
            <Button
              icon="pi pi-chevron-left"
              rounded
              text
              onClick={goPrev}
              disabled={clampedCursor === 0}
              aria-label={t('prev')}
            />
            <span className="fe-rev-nav-indicator">
              {t('navIndicator', { current: clampedCursor + 1, total })}
            </span>
            <Button
              icon="pi pi-chevron-right"
              rounded
              text
              onClick={goNext}
              disabled={clampedCursor >= total - 1}
              aria-label={t('next')}
            />
          </nav>

          {currentField && (
            <ReviewerFieldCard
              key={currentSchemaIndex}
              field={currentField}
              index={clampedCursor + 1}
              total={total}
              reviewState={currentReviewState}
              onChangeLabel={handleChangeLabel}
              onChangeField={mutateCurrentField}
              onConfirm={() => setStateAndAdvance('confirmed')}
              onMarkNa={() => setStateAndAdvance('na')}
              onSkip={() => setStateAndAdvance('skipped')}
            />
          )}

          <div className="fe-rev-finish">
            <Button
              icon="pi pi-flag"
              label={t('finish')}
              onClick={handleFinish}
              disabled={!allReviewed || approve.isPending}
              loading={approve.isPending}
            />
            {!allReviewed && (
              <span className="fe-rev-finish-hint">{t('finishHint')}</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
