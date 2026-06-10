import { getTagColor } from './tag-color';

interface TagChipProps {
  tag: string;
  onRemove?: () => void;
}

/** One tag chip with the hash-assigned colour (T3). */
export function TagChip({ tag, onRemove }: TagChipProps) {
  const c = getTagColor(tag);
  return (
    <span
      className="inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap"
      style={{ background: c.bg, color: c.fg }}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-85" aria-hidden />
      {tag}
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${tag}`}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="grid h-4 w-4 place-items-center rounded opacity-65 hover:bg-black/10 hover:opacity-100"
        >
          <i className="pi pi-times text-[10px]" aria-hidden />
        </button>
      )}
    </span>
  );
}
