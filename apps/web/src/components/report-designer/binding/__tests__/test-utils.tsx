// Shared test harness for Report Designer (RD-2) binding-UI RTL tests.
//
// Re-exports the next-intl render helper and the schema-validated factories
// from the elements test-utils so the binding tests share one source of truth.

export {
  renderWithIntl,
  makeLabelElement,
  makeFieldElement,
  makeTableElement,
  makeChartElement,
  makeKpiElement,
  makeImageElement,
  makeShapeElement,
  makeSubreportElement,
  makePageBreakElement,
  makeRenderData,
  makeInspectorDataSource,
  makeVariable,
  MAIN_COLUMNS,
} from '../../elements/__tests__/test-utils';
