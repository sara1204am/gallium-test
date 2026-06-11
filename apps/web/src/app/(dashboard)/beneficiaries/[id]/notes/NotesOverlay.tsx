'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import type { NotesController } from './useNotesController';
import { StickyNote } from './StickyNote';
import { OfficeShareBar } from './OfficeShareBar';

interface NotesOverlayProps {
  ctl: NotesController;
  officeName: string | null;
  canWrite: boolean;
}

// Floats every note over the whole detail page and provides a bottom-right dock
// with the count, an "Add a note" placement-mode toggle, and a compact share
// bar. In placement mode, clicking the empty layer drops a new note at the
// cursor and focuses it.
export function NotesOverlay({ ctl, officeName, canWrite }: NotesOverlayProps) {
  const t = useTranslations('beneficiaries.notes');
  const toast = useToast();
  const layerRef = useRef<HTMLDivElement>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const { notes, open, placing, setPlacing, setOpen, flashId, update, bringFront, addAt, flash } = ctl;

  useEffect(() => {
    if (!placing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlacing(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [placing, setPlacing]);

  if (!open) return null;

  const dropHere = async (e: React.MouseEvent) => {
    if (!placing || e.target !== layerRef.current) return;
    const rect = layerRef.current.getBoundingClientRect();
    const x = Math.round(Math.max(0, Math.min(e.clientX - rect.left - 115, rect.width - 230)));
    const y = Math.round(Math.max(0, Math.min(e.clientY - rect.top - 15, rect.height - 165)));
    const id = await addAt(x, y);
    setPlacing(false);
    if (id) {
      flash(id);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`.bene-sticky[data-note-id="${id}"] [contenteditable]`);
        el?.focus();
      }, 80);
      toast.success(t('dropped'), t('droppedMsg'));
    }
  };

  return (
    <>
      <div ref={layerRef} className={`bene-notes-layer ${placing ? 'placing' : ''}`} onClick={dropHere}>
        {notes.map((n) => (
          <StickyNote
            key={n.id}
            note={n}
            flash={flashId === n.id}
            canWrite={canWrite}
            boardRef={layerRef}
            onChange={update}
            onFront={() => bringFront(n.id)}
            onDelete={() => setConfirmDel(n.id)}
          />
        ))}
      </div>

      {placing && (
        <div className="fixed left-1/2 top-[78px] z-[95] flex -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-900 px-5 py-2 text-[13px] font-semibold text-white shadow-lg">
          <i className="pi pi-pencil" aria-hidden />
          {t('placeHint')}
        </div>
      )}

      <div className="fixed bottom-6 right-6 z-[90] w-64 rounded-2xl border border-[var(--color-border)] bg-white p-3.5 shadow-xl">
        <div className="mb-1 flex items-center gap-2.5">
          <i className="pi pi-bookmark text-[var(--color-primary)]" aria-hidden />
          <span className="flex-1 text-[14.5px] font-bold">{t('title')}</span>
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--color-primary-soft,#eff4ff)] px-1.5 text-[11px] font-bold text-[var(--color-primary)]">
            {notes.length}
          </span>
          <button
            type="button"
            className="grid h-[26px] w-[26px] place-items-center rounded-md text-[var(--color-muted)] hover:bg-[var(--color-surface-3,#f1f5f9)]"
            title={t('hide')}
            onClick={() => { setPlacing(false); setOpen(false); }}
          >
            <i className="pi pi-times" aria-hidden />
          </button>
        </div>
        <p className="mb-3 mt-0.5 text-xs leading-snug text-[var(--color-muted)]">
          {placing ? t('placeDockHint') : t('dockHint')}
        </p>
        {canWrite && (
          <Button
            className="w-full justify-center"
            label={placing ? t('cancelPlacement') : t('addNote')}
            icon={placing ? 'pi pi-times' : 'pi pi-plus'}
            severity={placing ? 'secondary' : undefined}
            onClick={() => setPlacing((p) => !p)}
          />
        )}
        <div className="mt-1">
          <OfficeShareBar officeName={officeName} compact />
        </div>
      </div>

      {confirmDel && (
        <Dialog
          visible
          onHide={() => setConfirmDel(null)}
          header={t('deleteTitle')}
          style={{ width: '28rem' }}
          breakpoints={{ '640px': '95vw' }}
          footer={
            <div className="flex justify-end gap-2">
              <Button label={t('cancel')} severity="secondary" outlined onClick={() => setConfirmDel(null)} />
              <Button
                label={t('delete')}
                severity="danger"
                icon="pi pi-trash"
                onClick={() => {
                  ctl.remove(confirmDel);
                  setConfirmDel(null);
                  toast.success(t('deleted'));
                }}
              />
            </div>
          }
        >
          <p className="m-0 text-sm text-[var(--color-muted)]">{t('deleteBody')}</p>
        </Dialog>
      )}
    </>
  );
}
