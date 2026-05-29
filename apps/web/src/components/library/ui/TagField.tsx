// `TagField` — controlled chip input for string tags.
//
// Enter or comma commits the current text as a tag; clicking the × on a chip
// removes it; Backspace on an empty input removes the last chip. Duplicates and
// blank entries are ignored. `placeholder` is supplied by the caller (translated).
'use client';

import { useState, type KeyboardEvent } from 'react';
import { Icon } from './Icon';

export interface TagFieldProps {
  /** Controlled list of tags. */
  value: string[];
  /** Called with the next list whenever a tag is added or removed. */
  onChange: (next: string[]) => void;
  /** Placeholder for the inline text input (translated by the caller). */
  placeholder?: string;
  /** `id` for label association (see `Field`). */
  id?: string;
  /** Accessible label for the text input when no visible label is associated. */
  ariaLabel?: string;
}

export function TagField({ value, onChange, placeholder, id, ariaLabel }: TagFieldProps) {
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const tag = raw.trim();
    if (!tag || value.includes(tag)) {
      setDraft('');
      return;
    }
    onChange([...value, tag]);
    setDraft('');
  };

  const removeTag = (tag: string) => {
    onChange(value.filter((t) => t !== tag));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
      e.preventDefault();
      removeTag(value[value.length - 1] as string);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 4,
        padding: '6px 8px',
        border: '1px solid var(--lib-border)',
        borderRadius: 'var(--lib-radius-md, 8px)',
        minHeight: 38,
        background: 'var(--lib-surface-2)',
        alignItems: 'center',
      }}
    >
      {value.map((tag) => (
        <span
          key={tag}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '2px 6px',
            borderRadius: 20,
            background: 'var(--lib-accent-surf)',
            color: 'var(--lib-accent)',
            fontSize: 11,
            fontWeight: 600,
            border: '1px solid var(--lib-accent-border)',
          }}
        >
          {tag}
          <button
            type="button"
            aria-label={`Remove ${tag}`}
            onClick={() => removeTag(tag)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              padding: 0,
              color: 'var(--lib-accent)',
            }}
          >
            <Icon name="x" size={10} />
          </button>
        </span>
      ))}
      <input
        id={id}
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => addTag(draft)}
        placeholder={value.length === 0 ? placeholder : ''}
        style={{
          border: 'none',
          outline: 'none',
          background: 'transparent',
          fontSize: 12.5,
          color: 'var(--lib-fg)',
          minWidth: 64,
          flex: 1,
          padding: '2px',
          fontFamily: 'inherit',
        }}
      />
    </div>
  );
}
