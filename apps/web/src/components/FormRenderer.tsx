// Backward-compat alias. The actual renderer lives in `./forms/` and is
// implemented across a registry + per-type components. Existing imports of
// `FormRenderer` continue to work.
export { Ga10FormsRenderer as FormRenderer } from './forms/Ga10FormsRenderer';
