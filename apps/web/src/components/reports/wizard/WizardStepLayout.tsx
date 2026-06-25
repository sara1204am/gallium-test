'use client';
// [WIZ-EPIC]
import React, { useEffect, useMemo, useState } from 'react';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { useTranslations } from 'next-intl';
import type { SpecExplain } from '@/lib/reports/ai-explain';
import type { AiLayoutConfig, LayoutGoal, LayoutPageSize, LayoutPreferredChart, LayoutStyle, LayoutVisualize, WizardData } from './wizard.types';

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
  onFinish: (canvasJson: unknown | null, aiMeta?: { explain: SpecExplain; payload: unknown }) => Promise<void>;
  /** Notifies the parent while a template is being created (blocks navigation). */
  onBusyChange?: (busy: boolean) => void;
}

const GOALS: { key: Exclude<LayoutGoal, 'detail'>; icon: string }[] = [
  { key: 'analyze', icon: 'pi pi-chart-line' },
  { key: 'indicators', icon: 'pi pi-gauge' },
  { key: 'formal', icon: 'pi pi-file' },
];

type Opt = { label: string; value: string | number | null };

export function WizardStepLayout({ data, onUpdate, onFinish, onBusyChange }: Props) {
  const t = useTranslations('reports.wizard.layout');
  const [mode, setMode] = useState<'choose' | 'configure'>('choose');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cfg, setCfg] = useState<AiLayoutConfig>(data.aiConfig ?? {});

  // Surface the creating state so the modal can lock its Back/Cancel/close controls.
  useEffect(() => { onBusyChange?.(loading); }, [loading, onBusyChange]);

  const columns = data.columns ?? [];
  const rowMode = data.prismaConfig?.rowMode ?? data.internalConfig?.rowMode ?? 'multiple';
  const isSingle = rowMode === 'single';

  // Suggestion chips derived from the actual datasource columns, so they stay
  // relevant to the data at hand (not hardcoded domain examples). Generic
  // fallbacks fill in when a column type is absent.
  const highlightChips = useMemo(() => {
    const numCol = columns.find((c) => c.type === 'number' || c.type === 'currency');
    const dateCol = columns.find((c) => c.type === 'date');
    const catCol = columns.find((c) => c.type === 'text');
    const out: string[] = [];
    if (numCol) out.push(t('chipHighValues', { field: numCol.label }));
    if (dateCol) out.push(t('chipTrend', { field: dateCol.label }));
    if (catCol) out.push(t('chipCompare', { field: catCol.label }));
    if (numCol && catCol) out.push(t('chipTotals', { field: numCol.label }));
    if (out.length < 2) out.push(t('chipGenericImportant'));
    if (out.length < 2) out.push(t('chipGenericGroup'));
    return [...new Set(out)].slice(0, 4);
  }, [columns, t]);

  function patchCfg(p: Partial<AiLayoutConfig>) {
    setCfg((prev) => ({ ...prev, ...p }));
  }

  async function generateLayout() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const goal: LayoutGoal | undefined = isSingle ? 'detail' : cfg.goal;
      const payload = {
        name: data.name || t('defaultReportName'),
        description: data.description,
        rowMode,
        columns: columns.map((c) => ({
          key: c.key, label: c.label, type: c.type,
          ...(c.isCalculated && c.expression ? { isCalculated: true, expression: c.expression } : {}),
        })),
        sampleData: (data.finalData ?? data.rawData ?? []).slice(0, 30),
        ...(goal ? { goal } : {}),
        ...(cfg.highlight?.trim() ? { highlight: cfg.highlight.trim() } : {}),
        // Content
        ...(cfg.visualize && cfg.visualize !== 'auto' ? { visualize: cfg.visualize } : {}),
        ...(cfg.kpiCount !== undefined ? { kpiCount: cfg.kpiCount } : {}),
        ...(cfg.tableCount ? { tableCount: cfg.tableCount } : {}),
        ...(cfg.tableTotals ? { tableTotals: cfg.tableTotals } : {}),
        ...(cfg.maxTableColumns ? { maxTableColumns: cfg.maxTableColumns } : {}),
        ...(cfg.groupBy ? { groupBy: cfg.groupBy } : {}),
        ...(cfg.chartCount ? { chartCount: cfg.chartCount } : {}),
        ...(cfg.preferredChart ? { preferredChart: cfg.preferredChart } : {}),
        // Presentation
        ...(cfg.orientation ? { orientation: cfg.orientation } : {}),
        ...(cfg.pageSize ? { pageSize: cfg.pageSize } : {}),
        ...(cfg.density ? { density: cfg.density } : {}),
        ...(cfg.style ? { style: cfg.style } : {}),
      };
      const res = await fetch('/api/reports/wizard/ai-generate-layout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errData = await res.json() as { error?: { code?: string; details?: unknown } };
        const d = errData.error?.details;
        throw new Error(typeof d === 'string' ? d : errData.error?.code ?? `Error ${res.status}`);
      }
      const { canvas, explain } = await res.json() as { canvas: unknown; explain: SpecExplain };
      onUpdate({ generatedCanvasState: canvas, aiLayoutAccepted: true, aiConfig: cfg });
      await onFinish(canvas, { explain, payload });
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

  // ── Small labeled-control helpers (keep the advanced panel readable) ───────────
  const groupHeader = (text: string) => (
    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginTop: 2 }}>{text}</div>
  );

  const selectField = (label: string, value: string | number | null, options: Opt[], onPick: (v: string | number | null) => void) => (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-[var(--color-fg)]">{label}</label>
      <Dropdown
        value={value}
        options={options}
        onChange={(e) => onPick((e.value as string | number | null) ?? null)}
        placeholder={options[0]?.label}
        className="w-full text-sm"
      />
    </div>
  );

  const segField = (label: string, value: string, options: { label: string; value: string }[], onPick: (v: string) => void) => (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-[var(--color-fg)]">{label}</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {options.map((o) => {
          const sel = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onPick(o.value)}
              style={{ flex: '1 1 auto', minWidth: 70, fontSize: 12, padding: '6px 10px', borderRadius: 8, border: `1.5px solid ${sel ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`, background: sel ? 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)', color: sel ? 'var(--color-primary, #2563eb)' : 'var(--color-fg, #111827)', cursor: 'pointer' }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  // ── Choose view ────────────────────────────────────────────────────────────────
  if (mode === 'choose') {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('heading')}</h2>
          <p className="text-sm text-[var(--color-muted)] mt-1">{t('description')}</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {/* Option 1: AI */}
          <div
            style={{
              border: '2px solid var(--color-border, #e5e7eb)', borderRadius: 12, padding: 20,
              background: 'var(--color-surface, #fff)', display: 'flex', flexDirection: 'column', gap: 12,
              cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.7 : 1, transition: 'all 0.2s',
            }}
            onClick={() => { if (!loading) setMode('configure'); }}
          >
            <span style={{ fontSize: 10, fontWeight: 'bold', color: 'var(--color-primary-fg, #fff)', background: 'var(--color-primary, #2563eb)', padding: '2px 8px', borderRadius: 999, alignSelf: 'flex-start' }}>
              {t('recommendedBadge')}
            </span>
            <div>
              <h3 className="font-semibold text-[var(--color-fg)] text-base">{t('aiCardTitle')}</h3>
              <p className="text-xs text-[var(--color-muted)] mt-1">{t('aiCardDescription')}</p>
            </div>
            <Button
              label={t('generateWithAi')}
              icon="pi pi-sparkles"
              className="p-button-sm w-full mt-auto"
              disabled={loading}
              onClick={(e) => { e.stopPropagation(); setMode('configure'); }}
            />
          </div>

          {/* Option 2: Blank canvas — unchanged */}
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
              <p className="text-xs text-[var(--color-muted)] mt-1">{t('manualCardDescription')}</p>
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
      </div>
    );
  }

  // ── Configure view ───────────────────────────────────────────────────────────
  const vis: LayoutVisualize = cfg.visualize ?? 'auto';
  const showTables = vis === 'tables' || vis === 'both';
  const showCharts = vis === 'charts' || vis === 'both';
  const countAutoOpt: Opt = { label: t('countAuto'), value: null };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { if (!loading) setMode('choose'); }}
          disabled={loading}
          className="text-sm text-[var(--color-muted)] hover:text-[var(--color-fg)] flex items-center gap-1"
          style={{ background: 'none', border: 'none', cursor: loading ? 'default' : 'pointer', padding: 0 }}
        >
          <i className="pi pi-arrow-left" style={{ fontSize: 12 }} /> {t('back')}
        </button>
      </div>
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('configHeading')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('configSubtitle')}</p>
      </div>

      {/* Goal (only for multi-row reports) */}
      {!isSingle ? (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-[var(--color-fg)]">{t('goalQuestion')}</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
            {GOALS.map((g) => {
              const selected = cfg.goal === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => patchCfg({ goal: selected ? undefined : g.key })}
                  disabled={loading}
                  style={{
                    textAlign: 'left', cursor: loading ? 'default' : 'pointer',
                    border: `1.5px solid ${selected ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
                    borderRadius: 10, padding: '10px 12px', background: selected ? 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)',
                    display: 'flex', gap: 8, alignItems: 'flex-start', transition: 'all 0.15s',
                  }}
                >
                  <i className={g.icon} style={{ fontSize: 16, color: selected ? 'var(--color-primary, #2563eb)' : 'var(--color-muted, #6b7280)', marginTop: 2 }} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: selected ? 'var(--color-primary, #2563eb)' : 'var(--color-fg, #111827)' }}>{t(`goal_${g.key}_title`)}</div>
                    <div style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)', marginTop: 2 }}>{t(`goal_${g.key}_desc`)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', background: 'var(--color-surface-2, #f9fafb)', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8, fontSize: 12, color: 'var(--color-muted, #6b7280)' }}>
          <i className="pi pi-id-card" style={{ marginTop: 1 }} /> {t('goalDetailNote')}
        </div>
      )}

      {/* Highlight */}
      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-[var(--color-fg)]">{t('highlightQuestion')}</label>
        <textarea
          value={cfg.highlight ?? ''}
          onChange={(e) => patchCfg({ highlight: e.target.value })}
          maxLength={500}
          rows={2}
          placeholder={t('highlightPlaceholder')}
          className="w-full rounded-lg border border-[var(--color-border)] p-2 text-sm focus:border-primary focus:outline-none"
          style={{ resize: 'vertical' }}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {highlightChips.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => patchCfg({ highlight: cfg.highlight?.trim() ? `${cfg.highlight.trim()}; ${text}` : text })}
              disabled={loading}
              style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, border: '1px solid var(--color-border, #e5e7eb)', background: 'var(--color-surface-2, #f9fafb)', color: 'var(--color-muted, #6b7280)', cursor: loading ? 'default' : 'pointer' }}
            >
              + {text}
            </button>
          ))}
        </div>
      </div>

      {/* Advanced options (collapsed by default) */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="text-sm text-[var(--color-muted)] hover:text-[var(--color-fg)] flex items-center gap-1.5 self-start"
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
        >
          <i className="pi pi-cog" style={{ fontSize: 12 }} />
          {t('advancedToggle')}
          <i className={`pi pi-chevron-${showAdvanced ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
        </button>

        {showAdvanced && (
          <div className="flex flex-col gap-4 p-3 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-md">
            {/* ── CONTENT (multi-row only) ───────────────────────────────────── */}
            {!isSingle && (
              <>
                {groupHeader(t('groupContent'))}

                {segField(t('visualizeLabel'), vis, [
                  { label: t('visualize_tables'), value: 'tables' },
                  { label: t('visualize_charts'), value: 'charts' },
                  { label: t('visualize_both'), value: 'both' },
                  { label: t('visualize_auto'), value: 'auto' },
                ], (v) => patchCfg({ visualize: v as LayoutVisualize }))}

                {selectField(t('kpiCountLabel'), cfg.kpiCount ?? null, [
                  countAutoOpt,
                  { label: t('countNone'), value: 0 },
                  { label: '2', value: 2 }, { label: '4', value: 4 }, { label: '6', value: 6 },
                ], (v) => patchCfg({ kpiCount: v === null ? undefined : Number(v) }))}

                {showTables && (
                  <>
                    {groupHeader(t('groupTables'))}
                    {selectField(t('tableCountLabel'), cfg.tableCount ?? null, [
                      countAutoOpt, { label: '1', value: 1 }, { label: '2', value: 2 }, { label: '3', value: 3 },
                    ], (v) => patchCfg({ tableCount: v === null ? undefined : Number(v) }))}
                    {selectField(t('maxColumnsLabel'), cfg.maxTableColumns ?? null, [
                      { label: t('maxColumnsAuto'), value: null }, ...[4, 6, 8, 10, 12].map((n) => ({ label: String(n), value: n })),
                    ], (v) => patchCfg({ maxTableColumns: v === null ? undefined : Number(v) }))}
                    {selectField(t('groupByLabel'), cfg.groupBy ?? null, [
                      { label: t('groupByNone'), value: null }, ...columns.map((c) => ({ label: c.label, value: c.key })),
                    ], (v) => patchCfg({ groupBy: (v as string | null) ?? undefined }))}
                    <button
                      type="button"
                      onClick={() => patchCfg({ tableTotals: !cfg.tableTotals })}
                      style={{ alignSelf: 'flex-start', fontSize: 12, padding: '5px 12px', borderRadius: 999, border: `1.5px solid ${cfg.tableTotals ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`, background: cfg.tableTotals ? 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)', color: cfg.tableTotals ? 'var(--color-primary, #2563eb)' : 'var(--color-fg, #111827)', cursor: 'pointer', display: 'flex', gap: 6, alignItems: 'center' }}
                    >
                      <i className={`pi ${cfg.tableTotals ? 'pi-check-circle' : 'pi-circle'}`} style={{ fontSize: 12 }} />
                      {t('totalsLabel')}
                    </button>
                  </>
                )}

                {showCharts && (
                  <>
                    {groupHeader(t('groupCharts'))}
                    {selectField(t('chartCountLabel'), cfg.chartCount ?? null, [
                      countAutoOpt, { label: '1', value: 1 }, { label: '2', value: 2 }, { label: '3', value: 3 },
                    ], (v) => patchCfg({ chartCount: v === null ? undefined : Number(v) }))}
                    {selectField(t('preferredChartLabel'), cfg.preferredChart ?? null, [
                      { label: t('preferredChartAuto'), value: null },
                      { label: t('preferredChartBar'), value: 'bar' },
                      { label: t('preferredChartLine'), value: 'line' },
                      { label: t('preferredChartPie'), value: 'pie' },
                    ], (v) => patchCfg({ preferredChart: (v as LayoutPreferredChart | null) ?? undefined }))}
                  </>
                )}
              </>
            )}

            {/* ── PRESENTATION (all) ─────────────────────────────────────────── */}
            {groupHeader(t('groupPresentation'))}
            {segField(t('orientationLabel'), cfg.orientation ?? 'portrait', [
              { label: t('orientationPortrait'), value: 'portrait' },
              { label: t('orientationLandscape'), value: 'landscape' },
            ], (v) => patchCfg({ orientation: v as 'portrait' | 'landscape' }))}
            {selectField(t('pageSizeLabel'), cfg.pageSize ?? 'A4', [
              { label: t('pageSizeA4'), value: 'A4' }, { label: t('pageSizeLetter'), value: 'Letter' }, { label: t('pageSizeLegal'), value: 'Legal' },
            ], (v) => patchCfg({ pageSize: v as LayoutPageSize }))}
            {segField(t('densityLabel'), cfg.density ?? 'comfortable', [
              { label: t('densityComfortable'), value: 'comfortable' }, { label: t('densityCompact'), value: 'compact' },
            ], (v) => patchCfg({ density: v as 'comfortable' | 'compact' }))}
            {segField(t('styleLabel'), cfg.style ?? '', [
              { label: t('style_professional'), value: 'professional' },
              { label: t('style_corporate'), value: 'corporate' },
              { label: t('style_modern'), value: 'modern' },
            ], (v) => patchCfg({ style: (cfg.style === v ? undefined : (v as LayoutStyle)) }))}
          </div>
        )}
      </div>

      {/* Generate */}
      <Button
        label={loading ? t('creatingTemplate') : t('generate')}
        icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
        className="p-button-sm self-start"
        disabled={loading}
        onClick={() => void generateLayout()}
      />

      {error && (
        <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-950/40 rounded-lg text-[var(--color-danger)] text-sm">
          <i className="pi pi-times-circle text-lg" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
