'use client';

import { useState } from 'react';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { EmptyState } from '@/components/EmptyState';
import type { BeneficiaryNote, NoteColor } from '@/lib/api/beneficiary-detail';
import { updateNote } from '@/lib/api/beneficiary-detail';
import type { NotesController } from './useNotesController';
import { NoteEditor } from './NoteEditor';
import { OfficeShareBar } from './OfficeShareBar';
import { NOTE_COLORS } from './note-colors';

interface NotesTabProps {
  ctl: NotesController;
  beneficiaryId: string;
  officeName: string | null;
  canWrite: boolean;
}

// Directory view of the same notes as colour cards, with locate-on-page, edit
// and delete. Mirrors the overlay's single source of truth (the controller).
export function NotesTab({ ctl, beneficiaryId, officeName, canWrite }: NotesTabProps) {
  const t = useTranslations('beneficiaries.notes');
  const toast = useToast();
  const { notes, open, setOpen, addAt, flash, locate, patch, remove } = ctl;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BeneficiaryNote | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const createFromTab = async (body: string, color: NoteColor) => {
    const off = notes.length % 5;
    const id = await addAt(40 + off * 26, 130 + off * 22, body, color);
    setAdding(false);
    setOpen(true);
    if (id) { flash(id); toast.success(t('added'), t('addedMsg')); }
  };

  const saveEdit = (body: string, color: NoteColor) => {
    if (!editing) return;
    patch(editing.id, { body, color });
    // Inline edits from the directory persist immediately (no drag debounce).
    updateNote(beneficiaryId, editing.id, { body, color }).catch(() => {});
    setEditing(null);
    toast.success(t('updated'));
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        {canWrite && <Button label={t('addNote')} icon="pi pi-plus" onClick={() => setAdding(true)} />}
      </div>

      <OfficeShareBar officeName={officeName} />

      <div className="mb-4 flex items-center gap-3.5 rounded-xl border border-[var(--color-border)] bg-gradient-to-b from-[var(--color-primary-soft,#eff4ff)] to-white p-4">
        <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl bg-[var(--color-primary)] text-white">
          <i className="pi pi-bookmark" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-bold">{open ? t('showingOnPage') : t('showOnPage')}</div>
          <div className="text-[13px] text-[var(--color-muted)]">{t('launcherSub')}</div>
        </div>
        <Button
          label={open ? t('hide') : t('showOnPageBtn')}
          icon={open ? 'pi pi-times' : 'pi pi-eye'}
          severity={open ? 'secondary' : undefined}
          outlined={open}
          onClick={() => setOpen((o) => !o)}
        />
      </div>

      {notes.length === 0 ? (
        <EmptyState
          icon="pi pi-bookmark"
          title={t('emptyTitle')}
          description={t('emptyBody')}
          action={canWrite ? <Button label={t('addFirst')} icon="pi pi-plus" onClick={() => setAdding(true)} /> : undefined}
        />
      ) : (
        <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
          {notes.map((n) => {
            const C = NOTE_COLORS[n.color];
            return (
              <div
                key={n.id}
                className="relative flex min-h-[132px] flex-col gap-2.5 rounded-[10px] border border-black/5 p-3.5 shadow-sm"
                style={{ background: C.bg, color: C.ink }}
              >
                <div className="flex-1 whitespace-pre-wrap break-words text-sm leading-normal">
                  {n.body || <span className="opacity-50">{t('emptyNote')}</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[11.5px] opacity-70">{n.author}</span>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" title={t('locate')} className="grid h-7 w-7 place-items-center rounded-md bg-black/5 text-black/50 hover:bg-black/15" onClick={() => locate(n.id)}>
                      <i className="pi pi-map-marker text-xs" aria-hidden />
                    </button>
                    {canWrite && (
                      <button type="button" title={t('edit')} className="grid h-7 w-7 place-items-center rounded-md bg-black/5 text-black/50 hover:bg-black/15" onClick={() => setEditing(n)}>
                        <i className="pi pi-pencil text-xs" aria-hidden />
                      </button>
                    )}
                    {canWrite && (
                      <button type="button" title={t('delete')} className="grid h-7 w-7 place-items-center rounded-md bg-black/5 text-black/50 hover:bg-black/15" onClick={() => setConfirmDel(n.id)}>
                        <i className="pi pi-trash text-xs" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {adding && <NoteEditor onSubmit={createFromTab} onCancel={() => setAdding(false)} />}
      {editing && (
        <NoteEditor
          title={t('editTitle')}
          submitLabel={t('saveChanges')}
          initialBody={editing.body}
          initialColor={editing.color}
          onSubmit={saveEdit}
          onCancel={() => setEditing(null)}
        />
      )}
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
              <Button label={t('delete')} severity="danger" icon="pi pi-trash" onClick={() => { remove(confirmDel); setConfirmDel(null); toast.success(t('deleted')); }} />
            </div>
          }
        >
          <p className="m-0 text-sm text-[var(--color-muted)]">{t('deleteBody')}</p>
        </Dialog>
      )}
    </div>
  );
}
