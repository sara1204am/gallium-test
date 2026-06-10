'use client';

// Dashboard Builder — AI custom widget renderer (port of the prototype
// `CustomWidget`). Renders an `AiWidgetSpec` by its `viz`:
//   • metric        → KPI-like card (value / subtitle / trend / sparkline)
//   • bar|line|pie  → ChartWidget (labels/values)
//   • list          → `.wlist` rows
// Falls back to EmptyState when the spec is missing.

import { useTranslations } from 'next-intl';

import type { AiWidgetSpec } from '@ga10/shared';

import { ChartWidget } from './ChartWidget';
import { EmptyState } from './WidgetStates';
import { Spark, StatusTag, resolvePill, toneFg, toneStyle } from './widget-shared';

export interface CustomWidgetProps {
  spec: AiWidgetSpec | undefined;
  view: boolean;
}

export function CustomWidget({ spec, view }: CustomWidgetProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  if (!spec) return <EmptyState />;

  const tone = spec.tone ?? 'blue';

  // ─── Metric (KPI-like) ──────────────────────────────────────────────────────
  if (spec.viz === 'metric') {
    const trend = spec.trend ?? 0;
    const trendCls = trend > 0 ? 'up' : trend < 0 ? 'down' : 'flat';
    const trendIcon =
      trend > 0 ? 'pi-arrow-up-right' : trend < 0 ? 'pi-arrow-down-right' : 'pi-minus';
    return (
      <div className={`kpi${view ? ' link' : ''}`}>
        <div className="kpi__value">{spec.value}</div>
        <div className="kpi__label">{spec.subtitle || spec.title}</div>
        {trend !== 0 && (
          <div className={`kpi__trend ${trendCls}`}>
            <i className={`pi ${trendIcon}`} style={{ fontSize: 11 }} />
            {t('kpi.trendVsLastMonth', { value: Math.abs(trend) })}
          </div>
        )}
        {Array.isArray(spec.spark) && spec.spark.length > 1 && (
          <Spark data={spec.spark} color={toneFg(tone)} />
        )}
      </div>
    );
  }

  // ─── List ────────────────────────────────────────────────────────────────────
  if (spec.viz === 'list') {
    const rows = spec.rows ?? [];
    if (!rows.length) return <EmptyState />;
    return (
      <div className="wlist">
        {rows.map((r, i) => {
          const status = resolvePill(r.pill);
          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: spec rows are positional, no stable id
              key={i}
              className={`wlist__row${view ? ' clickable' : ''}`}
            >
              <div className="wlist__ic" style={toneStyle(r.tone ?? tone)}>
                <i className={`pi ${r.icon ?? 'pi-circle-fill'}`} />
              </div>
              <div className="wlist__main">
                <div className="wlist__t">{r.title}</div>
                {r.sub && <div className="wlist__s">{r.sub}</div>}
              </div>
              {status ? (
                <StatusTag status={status} />
              ) : (
                r.meta && <span className="wlist__meta">{r.meta}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // ─── Chart (bar | line | pie) ─────────────────────────────────────────────────
  return (
    <ChartWidget
      data={{
        labels: spec.labels ?? [],
        values: spec.values ?? [],
        chartType: spec.viz,
      }}
      accentTone={tone}
    />
  );
}
