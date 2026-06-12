'use client';
// [WIZ-EPIC]
import React, { useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
  onFinish: (canvasJson: unknown | null) => Promise<void>;
  /** Notifies the parent while a template is being created (blocks navigation). */
  onBusyChange?: (busy: boolean) => void;
}

export function WizardStepLayout({ data, onUpdate, onFinish, onBusyChange }: Props) {
  const t = useTranslations('reports.wizard.layout');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Surface the creating state so the modal can lock its Back/Cancel/close controls.
  useEffect(() => { onBusyChange?.(loading); }, [loading, onBusyChange]);

  const columns = data.columns ?? [];
  const rowMode = data.prismaConfig?.rowMode ?? data.internalConfig?.rowMode ?? 'multiple';

  async function generateLayout() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reports/wizard/ai-generate-layout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name || t('defaultReportName'),
          description: data.description,
          rowMode,
          columns: columns.map((c) => ({
            key: c.key, label: c.label, type: c.type,
            // Carry calculated-column metadata so the engine can evaluate it at render time.
            ...(c.isCalculated && c.expression ? { isCalculated: true, expression: c.expression } : {}),
          })),
          // Real rows → the AI picks the right columns/charts and the engine sizes
          // table columns proportionally (auto-layout enrichment).
          sampleData: (data.finalData ?? data.rawData ?? []).slice(0, 30),
        }),
      });
      if (!res.ok) {
        const errData = await res.json() as { error?: { code?: string; details?: unknown } };
        const d = errData.error?.details;
        throw new Error(typeof d === 'string' ? d : errData.error?.code ?? `Error ${res.status}`);
      }
      const layout = await res.json() as unknown;
      onUpdate({ generatedCanvasState: layout, aiLayoutAccepted: true });
      await onFinish(layout);
      // loading stays true while navigating — component will unmount
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  }

  function handleManual() {
    if (loading) return;
    setLoading(true);
    onUpdate({ generatedCanvasState: null, aiLayoutAccepted: false });
    void onFinish(null);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('heading')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          {t('description')}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        {/* Option 1: AI */}
        <div
          style={{
            border: '2px solid var(--color-border, #e5e7eb)', borderRadius: 12, padding: 20,
            background: 'var(--color-surface, #fff)', display: 'flex', flexDirection: 'column', gap: 12,
            cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, transition: 'all 0.2s',
          }}
          onClick={() => { if (!loading) void generateLayout(); }}
        >
          <span style={{ fontSize: 10, fontWeight: 'bold', color: 'var(--color-primary-fg, #fff)', background: 'var(--color-primary, #2563eb)', padding: '2px 8px', borderRadius: 999, alignSelf: 'flex-start' }}>
            {t('recommendedBadge')}
          </span>
          <div>
            <h3 className="font-semibold text-[var(--color-fg)] text-base">{t('aiCardTitle')}</h3>
            <p className="text-xs text-[var(--color-muted)] mt-1">
              {t('aiCardDescription')}
            </p>
          </div>
          <Button
            label={t('generateWithAi')}
            icon="pi pi-sparkles"
            className="p-button-sm w-full mt-auto"
            loading={loading}
            disabled={loading}
            onClick={(e) => { e.stopPropagation(); void generateLayout(); }}
          />
        </div>

        {/* Option 2: Blank canvas */}
        <div
          style={{
            border: '2px solid var(--color-border, #e5e7eb)', borderRadius: 12, padding: 20,
            background: 'var(--color-surface, #fff)', display: 'flex', flexDirection: 'column', gap: 12,
            cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, transition: 'all 0.2s',
          }}
          onClick={() => { if (!loading) handleManual(); }}
        >
          <span style={{ fontSize: 10, fontWeight: 'bold', color: 'var(--color-muted, #6b7280)', background: 'var(--color-border, #e5e7eb)', padding: '2px 8px', borderRadius: 999, alignSelf: 'flex-start' }}>
            {t('manualBadge')}
          </span>
          <div>
            <h3 className="font-semibold text-[var(--color-fg)] text-base">{t('manualCardTitle')}</h3>
            <p className="text-xs text-[var(--color-muted)] mt-1">
              {t('manualCardDescription')}
            </p>
          </div>
          <Button
            label={t('blankCanvas')}
            icon="pi pi-pencil"
            className="p-button-sm p-button-secondary p-button-outlined w-full mt-auto"
            disabled={loading}
            onClick={(e) => { e.stopPropagation(); handleManual(); }}
          />
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-3 p-4 bg-[var(--color-surface-2)] rounded-lg text-[var(--color-muted)]">
          <i className="pi pi-spin pi-spinner text-lg text-[var(--color-primary)]" />
          <span className="text-sm">{t('creatingTemplate')}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-950/40 rounded-lg text-[var(--color-danger)] text-sm">
          <i className="pi pi-times-circle text-lg" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
