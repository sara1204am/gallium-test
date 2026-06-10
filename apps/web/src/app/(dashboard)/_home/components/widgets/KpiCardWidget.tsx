'use client';

// Dashboard Builder — KPI card renderer (port of the prototype `KpiWidget`).
//
// Renders a resolved `KpiData` payload: big value, label, trend badge
// (up/down/flat), inline-SVG sparkline, and a drill link (revealed on hover in
// view mode). The drill row text uses i18n; the route itself comes from the
// data payload.

import { useTranslations } from 'next-intl';

import type { KpiData, WidgetInstance } from '@ga10/shared';

import { Spark, toneFg } from './widget-shared';

export interface KpiCardWidgetProps {
  widget: WidgetInstance;
  data: KpiData;
  view: boolean;
}

function formatValue(v: string | number): string {
  return typeof v === 'number' ? v.toLocaleString('en-US') : v;
}

export function KpiCardWidget({
  widget,
  data,
  view,
}: KpiCardWidgetProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  const config = widget.config as { title?: string; showTrend?: boolean; showSpark?: boolean };

  const tone = data.tone ?? 'blue';
  const trend = data.trend ?? 0;
  const trendCls = trend > 0 ? 'up' : trend < 0 ? 'down' : 'flat';
  const trendIcon =
    trend > 0 ? 'pi-arrow-up-right' : trend < 0 ? 'pi-arrow-down-right' : 'pi-minus';
  const showSpark = config.showSpark !== false && Array.isArray(data.spark) && data.spark.length > 1;
  const showTrend = config.showTrend !== false && data.trend !== undefined;

  return (
    <div className={`kpi${view ? ' link' : ''}`}>
      <div className="kpi__value">{formatValue(data.value)}</div>
      <div className="kpi__label">{config.title || data.label}</div>
      {showTrend && (
        <div className={`kpi__trend ${trendCls}`}>
          <i className={`pi ${trendIcon}`} style={{ fontSize: 11 }} />
          {trend === 0
            ? t('kpi.noChange')
            : t('kpi.trendVsLastMonth', { value: Math.abs(trend) })}
        </div>
      )}
      {showSpark && data.spark && <Spark data={data.spark} color={toneFg(tone)} />}
      {data.drill && (
        <div className="kpi__drill">
          <i className="pi pi-arrow-up-right" style={{ fontSize: 10 }} />
          {t('kpi.openDrill', { target: data.drill })}
        </div>
      )}
    </div>
  );
}
