'use client';
// Command palette (#5): a searchable, keyboard-driven launcher (Ctrl+K) for the
// designer's most common actions. Presentational + generic — the caller supplies
// the command list (label + run), so it stays decoupled from the reducer.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';

export interface PaletteCommand {
  id: string;
  label: string;
  icon?: string;
  run: () => void;
}

interface CommandPaletteProps {
  visible: boolean;
  onHide: () => void;
  commands: PaletteCommand[];
  placeholder: string;
  emptyText: string;
}

export function CommandPalette({ visible, onHide, commands, placeholder, emptyText }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => c.label.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  // Reset + focus when opened.
  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setActive(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [visible]);

  useEffect(() => { setActive(0); }, [query]);

  function runAt(i: number) {
    const cmd = filtered[i];
    if (!cmd) return;
    onHide();
    cmd.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(filtered.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); runAt(active); }
    else if (e.key === 'Escape') { e.preventDefault(); onHide(); }
  }

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      showHeader={false}
      dismissableMask
      modal
      contentStyle={{ padding: 0, borderRadius: 12, overflow: 'hidden' }}
      style={{ width: 'min(560px, 92vw)' }}
    >
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '12px 14px', borderBottom: '1px solid var(--color-border, #e5e7eb)',
        }}
      >
        <i className="pi pi-search" style={{ color: 'var(--color-muted, #9ca3af)' }} />
        <InputText
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          style={{ border: 'none', boxShadow: 'none', width: '100%', fontSize: 14, padding: 0, background: 'transparent' }}
        />
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 4, maxHeight: 360, overflowY: 'auto' }}>
        {filtered.length === 0 && (
          <li style={{ padding: 16, textAlign: 'center', color: 'var(--color-muted, #9ca3af)', fontSize: 13 }}>{emptyText}</li>
        )}
        {filtered.map((cmd, i) => (
          <li key={cmd.id}>
            <button
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={() => runAt(i)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                border: 'none', cursor: 'pointer', padding: '9px 12px', borderRadius: 8, fontSize: 13.5,
                background: i === active ? 'var(--color-surface-hover, #eef2ff)' : 'transparent',
                color: 'var(--color-fg, #111827)',
              }}
            >
              {cmd.icon && <i className={`pi ${cmd.icon}`} style={{ fontSize: 14, color: 'var(--color-muted, #6b7280)', width: 16 }} />}
              <span>{cmd.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
