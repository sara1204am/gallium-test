// The calc-column expression evaluator now lives in @ga10/shared so the report
// renderers (the @react-pdf frontend engine AND the Puppeteer/HTML backend
// renderer in the shared package) can evaluate calculated columns at render
// time — not just the wizard. Re-exported here to keep the wizard's existing
// `./calc-eval` imports working.
export { evaluateCalc, type CalcResult } from '@ga10/shared';
