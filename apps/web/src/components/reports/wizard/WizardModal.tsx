'use client';
// [WIZ-EPIC]
import React, { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { getCsrfToken } from '@/lib/api/client';
import { WIZARD_PREVIEW_BTN_ID, type WizardData, type DsType } from './wizard.types';
import { WizardStepName } from './WizardStepName';
import { WizardStepDsType } from './WizardStepDsType';
import { WizardStepStatic } from './WizardStepStatic';
import { WizardStepInternal } from './WizardStepInternal';
import { WizardStepPrisma } from './WizardStepPrisma';
import { WizardStepRest } from './WizardStepRest';
import { WizardStepColumns } from './WizardStepColumns';
import { WizardStepPreview } from './WizardStepPreview';
import { WizardStepLayout } from './WizardStepLayout';

// ── Step bar ──────────────────────────────────────────────────────────────────

const STEP_LABELS = ['steps.name', 'steps.dsType', 'steps.configure', 'steps.columns', 'steps.preview', 'steps.layout'] as const;

function StepBar({ current, total }: { current: number; total: number }) {
  const t = useTranslations('reports.wizard');
  const items = STEP_LABELS.slice(0, total);

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', width: '100%', padding: '4px 0 20px', position: 'relative' }}>
      {items.map((key, idx) => {
        const isCompleted = idx < current;
        const isCurrent   = idx === current;
        return (
          <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
            {/* Connector line */}
            {idx < items.length - 1 && (
              <>
                <div style={{ position: 'absolute', left: '50%', top: 16, width: '100%', height: 2, background: 'var(--color-border, #e5e7eb)', zIndex: 0 }} />
                {isCompleted && (
                  <div style={{ position: 'absolute', left: '50%', top: 16, width: '100%', height: 2, background: 'var(--color-primary, #2563eb)', zIndex: 1, transition: 'width 0.4s ease' }} />
                )}
              </>
            )}

            {/* Circle */}
            <div
              style={{
                position: 'relative', zIndex: 2,
                width: 32, height: 32,
                borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 600,
                transition: 'all 0.25s ease',
                background: isCurrent
                  ? 'var(--color-primary, #2563eb)'
                  : isCompleted
                    ? 'var(--color-primary, #2563eb)'
                    : 'var(--color-surface, #fff)',
                border: isCurrent || isCompleted
                  ? 'none'
                  : '2px solid var(--color-border, #e5e7eb)',
                color: isCurrent || isCompleted ? 'var(--color-primary-fg, #fff)' : 'var(--color-faint, #9ca3af)',
                boxShadow: isCurrent ? '0 0 0 4px rgba(37,99,235,0.15)' : undefined,
                transform: isCurrent ? 'scale(1.1)' : 'scale(1)',
              }}
            >
              {isCompleted
                ? <i className="pi pi-check" style={{ fontSize: 11 }} />
                : (idx + 1)
              }
            </div>

            {/* Label */}
            <span
              style={{
                marginTop: 8,
                fontSize: isCurrent ? 12 : 11,
                fontWeight: isCurrent ? 700 : 500,
                color: isCurrent
                  ? 'var(--color-primary, #2563eb)'
                  : isCompleted
                    ? 'var(--color-fg, #111827)'
                    : 'var(--color-faint, #9ca3af)',
                textAlign: 'center',
                whiteSpace: 'nowrap',
                transition: 'color 0.2s',
              }}
            >
              {t(key)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Wizard → Datasource conversion ───────────────────────────────────────────

function buildDatasource(data: WizardData): Record<string, unknown> | undefined {
  if (!data.dsType) return undefined;
  const sample = (data.finalData ?? data.rawData ?? []).slice(0, 50);
  const cols = (data.columns ?? []).map((c) => ({
    key: c.key, label: c.label, type: c.type,
    currencyCode: c.currencyCode, visible: c.visible,
    isCalculated: c.isCalculated, expression: c.expression,
  }));
  const base: Record<string, unknown> = {
    id: crypto.randomUUID(),
    name: data.name,
    type: data.dsType,
    columns: cols,
    fields: cols.filter((c) => !c.isCalculated).map((c) => c.key),
    sampleData: sample,
  };
  switch (data.dsType) {
    case 'prisma-query': {
      const cfg = data.prismaConfig;
      const orderBy = (cfg?.orderBy ?? []).reduce<Record<string, string>>(
        (acc, o) => { acc[o.field] = o.dir; return acc; }, {},
      );
      return { ...base, model: cfg?.model, select: cfg?.select ?? [], where: cfg?.where ?? {}, orderBy, take: cfg?.take ?? 200, params: cfg?.params ?? [] };
    }
    case 'internal':
      return { ...base, queryKey: data.internalConfig?.queryKey };
    case 'rest-api':
      return { ...base, url: data.restConfig?.url, fields: cols.map((c) => c.key) };
    case 'static':
      return { ...base, data: data.rawData ?? [] };
    default:
      return base;
  }
}

// ── Main modal ────────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  onClose: () => void;
}

const INITIAL_DATA: WizardData = { name: '', description: '' };

// Total steps = 2 fixed (name + dsType) + 3 dynamic (configure + columns + preview) + 1 optional (layout AI)
// For now this shell manages steps 0 and 1; subsequent phases add steps 2+
const TOTAL_STEPS = 6;
const LAST_CONFIG_STEP = 1; // last step handled in this shell

export default function WizardModal({ open, onClose }: Props) {
  const t = useTranslations('reports.wizard');
  const tm = useTranslations('reports.wizard.modal');
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<WizardData>(INITIAL_DATA);
  const [nameError, setNameError] = useState('');
  const [finishError, setFinishError] = useState<string | null>(null);
  // True while the final step is creating the template (empty or AI). Locks all
  // navigation/close controls so the user can't leave mid-creation.
  const [creating, setCreating] = useState(false);
  // Configure step (2): the Next button stays enabled, but advancing requires a
  // loaded preview. This flag drives the inline "click Ver datos first" hint.
  const [previewHint, setPreviewHint] = useState(false);

  const patch = useCallback((updates: Partial<WizardData>) => {
    setData((prev) => ({ ...prev, ...updates }));
  }, []);

  function handleClose() {
    if (creating) return; // don't allow closing while a template is being created
    setStep(0);
    setData(INITIAL_DATA);
    setNameError('');
    setFinishError(null);
    setCreating(false);
    onClose();
  }

  async function handleFinish(canvasJson: unknown | null, aiMeta?: { explain: unknown; payload: unknown }) {
    setFinishError(null);
    const csrf = getCsrfToken();
    const res = await fetch('/api/reports/wizard/finish', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
      body: JSON.stringify({
        name: data.name.trim() || tm('defaultTemplateName'),
        description: data.description,
        ...(canvasJson ? { canvasJson } : {}),
        datasource: buildDatasource(data),
      }),
    });
    if (!res.ok) {
      const errData = await res.json() as { error?: { code?: string } };
      throw new Error(errData.error?.code ?? `Error ${res.status}`);
    }
    const { id } = await res.json() as { id: string };
    // Hand off the AI proposal (explanation + regenerate payload) to the designer,
    // keyed by the new template id; the designer reads + clears it on mount.
    if (aiMeta) {
      try { sessionStorage.setItem(`ga10-report-ai-proposal:${id}`, JSON.stringify(aiMeta)); } catch { /* sessionStorage unavailable */ }
    }
    // Keep the wizard (and its "Creando plantilla…" spinner) on screen while the
    // designer route loads — navigating to it unmounts this modal. Closing first
    // left a blank gap between the modal disappearing and the designer appearing.
    router.push(`/reports/designer/${id}`);
  }

  function validate(): boolean {
    if (step === 0) {
      if (!data.name.trim() || data.name.trim().length < 3) {
        setNameError(t('nameErrorMin'));
        return false;
      }
      setNameError('');
    }
    if (step === 1 && !data.dsType) {
      return false;
    }
    return true;
  }

  // Step 2 advances only once a preview has populated rawData + columns.
  const previewLoaded = (data.rawData?.length ?? 0) > 0 && (data.columns?.length ?? 0) > 0;

  // Hide the hint as soon as a preview lands or the user leaves the configure step.
  useEffect(() => {
    if (previewLoaded || step !== 2) setPreviewHint(false);
  }, [previewLoaded, step]);

  function handleNext() {
    if (!validate()) return;
    // Configure step: don't hard-disable Next (unintuitive). If the user hasn't
    // loaded a preview yet, surface a hint and pull focus to the "Ver datos"
    // button instead of silently doing nothing.
    if (step === 2 && !previewLoaded) {
      setPreviewHint(true);
      requestAnimationFrame(() => {
        const btn = document.getElementById(WIZARD_PREVIEW_BTN_ID);
        if (!btn) return;
        btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
        btn.focus();
        // Brief glow to invite the click, then fade out.
        btn.style.transition = 'box-shadow 0.3s ease';
        btn.style.boxShadow = '0 0 0 4px rgba(37,99,235,0.4)';
        window.setTimeout(() => { btn.style.boxShadow = ''; }, 1800);
      });
      return;
    }
    setStep((s) => s + 1);
  }

  function handleBack() {
    setStep((s) => Math.max(0, s - 1));
  }

  const canAdvance =
    step === 0 ? data.name.trim().length >= 3 :
    step === 1 ? !!data.dsType :
    // Step 2: keep Next enabled; handleNext nudges to load a preview first.
    step === 2 ? true :
    step === 3 ? (data.columns ?? []).some((c) => c.visible) :
    true;

  const isLastStep = step === TOTAL_STEPS - 1;

  const header = (
    <div style={{ paddingBottom: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: 'color-mix(in srgb, var(--color-success) 14%, var(--color-surface, #fff))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <i className="pi pi-plus-circle" style={{ fontSize: 18, color: 'var(--color-success, #16a34a)' }} />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--color-fg, #111827)' }}>{t('title')}</div>
          <div style={{ fontSize: 12, color: 'var(--color-muted, #6b7280)' }}>{t('subtitle')}</div>
        </div>
      </div>
    </div>
  );

  const footer = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {finishError && (
        <div style={{ fontSize: 12, color: 'var(--color-danger, #dc2626)', background: 'color-mix(in srgb, var(--color-danger) 14%, var(--color-surface, #fff))', padding: '6px 12px', borderRadius: 6 }}>
          <i className="pi pi-times-circle" style={{ marginRight: 6 }} />{finishError}
        </div>
      )}
      {previewHint && step === 2 && (
        <div style={{ fontSize: 12, color: 'var(--color-warning, #b45309)', background: 'color-mix(in srgb, var(--color-warning) 16%, var(--color-surface, #fff))', border: '1px solid color-mix(in srgb, var(--color-warning) 40%, transparent)', padding: '6px 12px', borderRadius: 6 }}>
          <i className="pi pi-exclamation-triangle" style={{ marginRight: 6 }} />{t('nav.previewRequired')}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Button
          label={t('nav.back')}
          severity="secondary"
          outlined
          size="small"
          onClick={handleBack}
          disabled={step === 0 || creating}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <Button
            label={t('nav.skip')}
            text
            severity="secondary"
            size="small"
            onClick={handleClose}
            disabled={creating}
          />
          {!isLastStep && (
            <Button
              label={t('nav.next')}
              icon="pi pi-arrow-right"
              iconPos="right"
              size="small"
              onClick={handleNext}
              disabled={!canAdvance}
            />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={handleClose}
      header={header}
      footer={footer}
      style={{ width: '720px', maxWidth: '95vw' }}
      modal
      draggable={false}
      resizable={false}
      closable={!creating}
      closeOnEscape={step === 0 && !creating}
      pt={{
        content: { style: { padding: '0 24px 8px' } },
        header: { style: { padding: '16px 24px 8px' } },
        footer: { style: { padding: '12px 24px 16px', borderTop: '1px solid var(--color-border, #e5e7eb)' } },
      }}
    >
      {/* Step bar */}
      <div style={{ padding: '12px 0 4px' }}>
        <StepBar current={step} total={TOTAL_STEPS} />
      </div>

      {/* Step content */}
      <div style={{ minHeight: 320, paddingBottom: 8 }}>
        {step === 0 && (
          <WizardStepName
            name={data.name}
            description={data.description ?? ''}
            onChangeName={(v) => { patch({ name: v }); if (nameError) setNameError(''); }}
            onChangeDescription={(v) => patch({ description: v })}
            nameError={nameError}
          />
        )}

        {step === 1 && (
          <WizardStepDsType
            selected={data.dsType as DsType | undefined}
            onChange={(type) => patch({ dsType: type })}
          />
        )}

        {/* Step 2 — Configure datasource */}
        {step === 2 && data.dsType === 'static'       && <WizardStepStatic   data={data} onUpdate={patch} />}
        {step === 2 && data.dsType === 'internal'     && <WizardStepInternal data={data} onUpdate={patch} />}
        {step === 2 && data.dsType === 'prisma-query' && <WizardStepPrisma   data={data} onUpdate={patch} />}
        {step === 2 && data.dsType === 'rest-api' && <WizardStepRest data={data} onUpdate={patch} />}

        {/* Step 3 — Column manager */}
        {step === 3 && (
          <WizardStepColumns data={data} onUpdate={patch} />
        )}

        {/* Step 4 — Preview */}
        {step === 4 && (
          <WizardStepPreview data={data} onUpdate={patch} />
        )}

        {/* Step 5 — Layout */}
        {step === 5 && (
          <WizardStepLayout
            data={data}
            onUpdate={patch}
            onBusyChange={setCreating}
            onFinish={async (canvasJson, aiMeta) => {
              try {
                await handleFinish(canvasJson, aiMeta);
              } catch (err) {
                setFinishError(err instanceof Error ? err.message : tm('createError'));
              }
            }}
          />
        )}
      </div>
    </Dialog>
  );
}
