'use client';

import { useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { NoteColor } from '@/lib/api/beneficiary-detail';
import { NOTE_COLORS, NOTE_PALETTE } from './note-colors';

interface NoteEditorProps {
  initialBody?: string;
  initialColor?: NoteColor;
  title?: string;
  submitLabel?: string;
  onSubmit: (body: string, color: NoteColor) => void;
  onCancel: () => void;
}

export function NoteEditor({
  initialBody = '',
  initialColor = 'yellow',
  title,
  submitLabel,
  onSubmit,
  onCancel,
}: NoteEditorProps) {
  const t = useTranslations('beneficiaries.notes');
  const [body, setBody] = useState(initialBody);
  const [color, setColor] = useState<NoteColor>(initialColor);

  return (
    <Dialog
      visible
      onHide={onCancel}
      header={title ?? t('addTitle')}
      style={{ width: '32rem' }}
      breakpoints={{ '640px': '95vw' }}
      footer={
        <div className="flex justify-end gap-2">
          <Button label={t('cancel')} severity="secondary" outlined onClick={onCancel} />
          <Button label={submitLabel ?? t('create')} disabled={!body.trim()} onClick={() => onSubmit(body.trim(), color)} />
        </div>
      }
    >
      <p className="mb-3 text-sm text-[var(--color-muted)]">{t('shareHint')}</p>
      <label className="mb-1.5 block text-[13px] font-semibold text-[var(--color-fg-2,#334155)]">{t('noteLabel')}</label>
      <InputTextarea
        autoFocus
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        rows={5}
        className="w-full"
        placeholder={t('placeholder')}
      />
      <div className="mb-3 mt-1 text-xs text-[var(--color-muted)]">{body.length}/2000</div>
      <label className="mb-1.5 block text-[13px] font-semibold text-[var(--color-fg-2,#334155)]">{t('colourLabel')}</label>
      <div className="flex gap-2.5">
        {NOTE_PALETTE.map((c: NoteColor) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            className="h-[30px] w-[30px] rounded-full border-2 border-white"
            style={{ background: NOTE_COLORS[c].bg, boxShadow: color === c ? '0 0 0 2px var(--color-primary)' : '0 0 0 1px rgba(0,0,0,.12)' }}
            onClick={() => setColor(c)}
          />
        ))}
      </div>
    </Dialog>
  );
}
