// Status pill reused across the list and detail (active / inactive / deleted).
// Shared shape/sizing with form-status and priority badges for visual rhythm.
type Status = 'active' | 'inactive' | 'deleted' | string | null;

const FALLBACK = { cls: 'bg-slate-100 text-slate-500', label: 'Inactive' };
const MAP: Record<string, { cls: string; label: string }> = {
  active: { cls: 'bg-emerald-100 text-emerald-700', label: 'Active' },
  inactive: FALLBACK,
  deleted: { cls: 'bg-red-100 text-red-600', label: 'Deleted' },
};

export function StatusBadge({ status, slim }: { status: Status; slim?: boolean }) {
  const { cls, label } = MAP[status ?? 'inactive'] ?? FALLBACK;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${cls} ${
        slim ? 'h-[21px] px-2.5 text-xs' : 'h-6 px-2.5 text-xs'
      }`}
    >
      {!slim && <span className="h-[7px] w-[7px] rounded-full bg-current" aria-hidden />}
      {label}
    </span>
  );
}
