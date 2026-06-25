import type { LayoutSpec } from './layout-spec';
import type { AutoLayoutColumn } from './auto-layout';
import type { SpecExplain, SpecReason, SpecReasonCode, SpecSummaryItem } from '@/lib/reports/ai-explain';

// Deterministic explanation of a generated layout: WHAT blocks it has and WHY the
// engine chose them (from the spec + the detected column types). Pure function —
// no AI, no tokens. Output is structured tokens, rendered to localized text on the
// client (AiProposalDrawer).

export function describeSpec(spec: LayoutSpec, columns: AutoLayoutColumn[]): SpecExplain {
  const labelOf = new Map(columns.map((c) => [c.key, c.label] as const));
  const lbl = (key?: string): string | undefined => (key ? labelOf.get(key) ?? key : undefined);

  const numericLabels = columns
    .filter((c) => c.type === 'number' || c.type === 'currency')
    .map((c) => c.label);
  const hasDateColumn = columns.some((c) => c.type === 'date');

  const summary: SpecSummaryItem[] = [];
  const reasonCodes = new Map<SpecReasonCode, string[] | undefined>(); // code → fields (first wins)
  const addReason = (code: SpecReasonCode, fields?: string[]) => {
    if (!reasonCodes.has(code)) reasonCodes.set(code, fields);
  };

  let hasKpi = false;
  let hasChart = false;
  let hasTable = false;

  for (const block of spec.blocks) {
    switch (block.type) {
      case 'kpiRow': {
        hasKpi = true;
        summary.push({ type: 'kpiRow', count: block.items.length, labels: block.items.map((i) => i.label) });
        break;
      }
      case 'chart': {
        hasChart = true;
        const xLabel = lbl(block.xField);
        summary.push({
          type: 'chart',
          chartType: block.chartType,
          labels: [lbl(block.xField), lbl(block.yField)].filter((v): v is string => Boolean(v)),
        });
        // A date x-axis means a temporal trend; otherwise a categorical comparison.
        const xIsDate = columns.find((c) => c.key === block.xField)?.type === 'date';
        if (xIsDate || hasDateColumn) addReason('date-trend', xLabel ? [xLabel] : undefined);
        else addReason('category-compare', xLabel ? [xLabel] : undefined);
        break;
      }
      case 'table': {
        hasTable = true;
        const groupLabel = lbl(block.groupBy);
        summary.push({
          type: 'table',
          count: block.columns.length,
          ...(groupLabel ? { groupBy: groupLabel } : {}),
          ...(block.showTotals ? { totals: true } : {}),
        });
        if (groupLabel) addReason('category-grouped', [groupLabel]);
        if (block.showTotals) addReason('totals', numericLabels.length ? numericLabels : undefined);
        break;
      }
      case 'fields': {
        summary.push({ type: 'fields', count: block.items.length });
        addReason('detail-fields');
        break;
      }
      // text / spacer carry no data semantics — omitted from the summary.
      default:
        break;
    }
  }

  if (hasKpi && numericLabels.length) addReason('numeric-summary', numericLabels);
  // A table with no chart/KPIs reads as a formal export-oriented layout.
  if (hasTable && !hasChart && !hasKpi) addReason('formal-table');

  const reasons: SpecReason[] = [...reasonCodes.entries()].map(([code, fields]) => ({
    code,
    ...(fields && fields.length ? { fields } : {}),
  }));

  return { summary, reasons };
}
