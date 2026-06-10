'use client';

import { useRef, useState } from 'react';
import type { BeneficiaryNote, NoteColor } from '@/lib/api/beneficiary-detail';
import { NOTE_COLORS, NOTE_PALETTE } from './note-colors';

interface StickyNoteProps {
  note: BeneficiaryNote;
  flash: boolean;
  canWrite: boolean;
  boardRef: React.RefObject<HTMLDivElement | null>;
  onChange: (note: BeneficiaryNote, persist?: boolean) => void;
  onFront: () => void;
  onDelete: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

export function StickyNote({ note, flash, canWrite, boardRef, onChange, onFront, onDelete }: StickyNoteProps) {
  const C = NOTE_COLORS[note.color];
  const [dragging, setDragging] = useState(false);
  const [palette, setPalette] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ mx: number; my: number; x: number; y: number; w: number; h: number } | null>(null);
  // Holds the latest value produced during a drag/resize so the persist on
  // pointer-up uses the moved value, not the stale `note` captured at start.
  const latest = useRef<BeneficiaryNote>(note);

  const onPointerDownHeader = (e: React.PointerEvent) => {
    if (!canWrite || (e.target as HTMLElement).closest('.sn-btn')) return;
    e.preventDefault();
    onFront();
    setDragging(true);
    start.current = { mx: e.clientX, my: e.clientY, x: note.x, y: note.y, w: note.w, h: note.h };
    latest.current = note;
    const move = (ev: PointerEvent) => {
      const board = boardRef.current?.getBoundingClientRect();
      if (!board || !start.current) return;
      const nx = clamp(start.current.x + (ev.clientX - start.current.mx), 0, Math.max(0, board.width - note.w));
      const ny = clamp(start.current.y + (ev.clientY - start.current.my), 0, Math.max(0, board.height - note.h));
      const next = { ...note, x: Math.round(nx), y: Math.round(ny) };
      latest.current = next;
      onChange(next);
    };
    const up = () => {
      setDragging(false);
      onChange(latest.current, true);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  };

  const onPointerDownResize = (e: React.PointerEvent) => {
    if (!canWrite) return;
    e.preventDefault();
    e.stopPropagation();
    onFront();
    start.current = { mx: e.clientX, my: e.clientY, x: note.x, y: note.y, w: note.w, h: note.h };
    latest.current = note;
    const move = (ev: PointerEvent) => {
      if (!start.current) return;
      const nw = clamp(start.current.w + (ev.clientX - start.current.mx), 160, 520);
      const nh = clamp(start.current.h + (ev.clientY - start.current.my), 120, 440);
      const next = { ...note, w: Math.round(nw), h: Math.round(nh) };
      latest.current = next;
      onChange(next);
    };
    const up = () => {
      onChange(latest.current, true);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  };

  const commitBody = () => {
    const t = bodyRef.current?.innerText ?? '';
    if (t !== note.body) onChange({ ...note, body: t }, true);
  };

  return (
    <div
      data-note-id={note.id}
      className={`bene-sticky ${dragging ? 'dragging' : ''} ${flash ? 'flash' : ''}`}
      style={{ left: note.x, top: note.y, width: note.w, height: note.h, background: C.bg, zIndex: note.zIndex }}
      onPointerDown={onFront}
    >
      <div
        className="flex h-[30px] items-center gap-1 rounded-t-[4px] px-2.5"
        style={{ background: C.head, cursor: canWrite ? 'grab' : 'default' }}
        onPointerDown={onPointerDownHeader}
      >
        <i className="pi pi-ellipsis-v mr-auto text-xs text-black/30" aria-hidden />
        {canWrite && (
          <div className="relative">
            <button
              type="button"
              className="sn-btn grid h-6 w-6 place-items-center rounded text-black/50 hover:bg-black/10"
              title="Colour"
              onClick={(e) => { e.stopPropagation(); setPalette((p) => !p); }}
            >
              <span className="block h-[13px] w-[13px] rounded-full" style={{ background: C.ink }} />
            </button>
            {palette && (
              <div
                className="absolute left-0 top-7 z-10 flex gap-1.5 rounded-lg border border-[var(--color-border)] bg-white p-2 shadow-lg"
                onPointerDown={(e) => e.stopPropagation()}
              >
                {NOTE_PALETTE.map((c: NoteColor) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    className="h-[22px] w-[22px] rounded-full border-2 border-white"
                    style={{ background: NOTE_COLORS[c].bg, boxShadow: note.color === c ? '0 0 0 2px var(--color-primary)' : '0 0 0 1px rgba(0,0,0,.12)' }}
                    onClick={() => { onChange({ ...note, color: c }, true); setPalette(false); }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        {canWrite && (
          <button
            type="button"
            className="sn-btn grid h-6 w-6 place-items-center rounded text-black/50 hover:bg-black/10"
            title="Delete"
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
          >
            <i className="pi pi-trash text-xs" aria-hidden />
          </button>
        )}
      </div>
      <div
        ref={bodyRef}
        className="flex-1 overflow-hidden whitespace-pre-wrap break-words px-3 pb-3 pt-1.5 text-sm leading-snug outline-none"
        style={{ color: C.ink, cursor: canWrite ? 'text' : 'default' }}
        contentEditable={canWrite}
        suppressContentEditableWarning
        onBlur={commitBody}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {note.body}
      </div>
      <div className="px-3 pb-2 text-[11px]" style={{ color: C.ink, opacity: 0.6 }}>
        {note.author}
      </div>
      {canWrite && (
        <div
          className="absolute bottom-0.5 right-0.5 grid h-4 w-4 cursor-nwse-resize place-items-center text-black/30"
          onPointerDown={onPointerDownResize}
        >
          <i className="pi pi-arrow-down-right text-[10px]" aria-hidden />
        </div>
      )}
    </div>
  );
}
