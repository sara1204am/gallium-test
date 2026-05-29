'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface Props {
  visible: boolean;
  onConfirm: (tags: string[]) => void;
  onCancel: () => void;
}

export function LibraryTagPickerDialog({ visible, onConfirm, onCancel }: Props) {
  const t = useTranslations('dashboardPages.library');
  const [tags, setTags] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (visible) {
      setTags([]);
      setDraft('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [visible]);

  function addTag(raw: string) {
    const tag = raw.trim();
    if (!tag || tags.includes(tag)) return;
    setTags((prev) => [...prev, tag]);
    setDraft('');
  }

  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Escape') {
      onCancel();
    }
  }

  function handleConfirm() {
    const finalTags = [...tags];
    if (draft.trim()) finalTags.push(draft.trim());
    onConfirm(finalTags);
  }

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div className="relative z-10 bg-[var(--lib-surface)] rounded-[var(--lib-radius-2xl)] shadow-[var(--lib-shadow)] border border-[var(--lib-border)] p-6 w-full max-w-md mx-4">
        <h2 className="text-base font-semibold text-[var(--lib-fg)] mb-1">
          {t('bulk.tagDialog.title')}
        </h2>
        <p className="text-sm text-[var(--lib-fg-muted)] mb-4">
          {t('bulk.tagDialog.hint')}
        </p>

        {/* Tag chips + input */}
        <div className="flex flex-wrap items-center gap-1.5 p-2.5 border border-[var(--lib-border)] rounded-[var(--lib-radius-xl)] min-h-[48px] bg-[var(--lib-surface-2)] focus-within:border-[var(--lib-accent)] transition-colors mb-4">
          {tags.map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--lib-accent-surf)] text-[var(--lib-accent)] border border-[var(--lib-accent-border)] text-xs font-medium"
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="leading-none text-[var(--lib-accent)] hover:opacity-70"
              >
                ×
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => addTag(draft)}
            placeholder={tags.length === 0 ? 'Type a tag and press Enter…' : ''}
            className="flex-1 min-w-[120px] bg-transparent text-sm text-[var(--lib-fg)] outline-none placeholder:text-[var(--lib-fg-subtle)]"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm text-[var(--lib-fg-muted)] bg-[var(--lib-surface-2)] hover:bg-[var(--lib-accent-surf)] rounded-[var(--lib-radius-lg)] transition-colors"
          >
            {t('bulk.tagDialog.cancel')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={tags.length === 0 && !draft.trim()}
            className="px-4 py-2 text-sm text-[var(--color-primary-fg)] bg-[var(--lib-accent)] hover:opacity-90 rounded-[var(--lib-radius-lg)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('bulk.tagDialog.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
