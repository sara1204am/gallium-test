// Re-exports of primitives shared with the Alerts module, so the DataBrowser +
// Library redesign consumes a single source of truth (Spec B: databrowser-ui
// re-exports Icon/Select/Checkbox/Avatar from components/alerts/primitives).
// The canonical app toast (`useToast`) is re-exported too — the redesign does
// NOT ship a bespoke toast; it reuses the global PrimeReact-backed toast.

export { Icon, type IconProps } from '../alerts/Icon';
export { Avatar, Checkbox, Select, type NamedUser } from '../alerts/primitives';
export { useToast, type UndoToastOptions } from '@/context/ToastContext';
