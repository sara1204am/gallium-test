// EditResourceModal — edit name / category / description / tags / url of an
// existing resource. Visibility is driven by the store `editTarget`. Saves via
// `updateLibraryItem` and reports the fresh item through `onSaved` so the
// caller can update its list optimistically.
'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { type LibraryItem, updateLibraryItem } from '@/lib/api/library';
import { useToast } from '@/context/ToastContext';
import { useLibraryStore } from '@/store/library';
import { CATEGORY_COLORS, TYPE_META } from '@/lib/library-constants';
import { deriveFormat, formatBytes } from '@/lib/resource-utils';
import { Modal } from '@/components/library/ui/Modal';
import { Field } from '@/components/library/ui/Field';
import { TagField } from '@/components/library/ui/TagField';
import { Icon } from '@/components/library/ui/Icon';
import { StatusPill } from '@/components/library/cells/StatusPill';

export interface EditResourceModalProps {
  /** Called with the updated item after a successful save. */
  onSaved: (item: LibraryItem) => void;
}

interface EditForm {
  name: string;
  category: string;
  description: string;
  tags: string[];
  url: string;
}

const EMPTY: EditForm = { name: '', category: '', description: '', tags: [], url: '' };

export function EditResourceModal({ onSaved }: EditResourceModalProps) {
  const t = useTranslations('dashboardPages');
  const toast = useToast();
  const editTarget = useLibraryStore((s) => s.editTarget);
  const setEditTarget = useLibraryStore((s) => s.setEditTarget);
  const nameId = useId();
  const catId = useId();
  const descId = useId();
  const urlId = useId();
  const catListId = useId();

  const [form, setForm] = useState<EditForm>(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (editTarget) {
      setForm({
        name: editTarget.name ?? '',
        category: editTarget.categoryCt ?? '',
        description: editTarget.description ?? '',
        tags: editTarget.tags ?? [],
        url: editTarget.url ?? '',
      });
    }
  }, [editTarget]);

  const close = () => setEditTarget(null);
  const setF = <K extends keyof EditForm>(k: K, v: EditForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!editTarget || !form.name.trim() || busy) return;
    setBusy(true);
    const isLink = editTarget.type === 'link';
    try {
      const updated = await updateLibraryItem(editTarget.id, {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        categoryCt: form.category.trim() || undefined,
        tags: form.tags,
        ...(isLink && form.url.trim() ? { url: form.url.trim() } : {}),
      });
      onSaved(updated);
      close();
      toast.success(t('library.toast.updated'));
    } catch {
      toast.error(t('library.toast.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (!editTarget) return null;
  const r = editTarget;
  const meta = TYPE_META[r.type];
  const format = deriveFormat(r.fileName, r.fileMime);

  return (
    <Modal
      visible={Boolean(editTarget)}
      onHide={close}
      width="520px"
      header={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--lib-fg)' }}>
            {t('library.edit.title')}
          </span>
          <span
            style={{
              fontSize: 12,
              color: 'var(--lib-fg-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 420,
            }}
          >
            {r.name}
          </span>
        </div>
      }
    >
      <div style={{ padding: '8px 4px 4px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '9px 12px',
            background: 'var(--lib-surface-2)',
            borderRadius: 'var(--lib-radius-md, 8px)',
            border: '1px solid var(--lib-border)',
          }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 7,
              background: meta.bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name={meta.icon as never} size={13} color={meta.color} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--lib-fg)',
                textTransform: 'capitalize',
              }}
            >
              {meta.label}
            </div>
            {format ? (
              <div style={{ fontSize: 11, color: 'var(--lib-fg-muted)' }}>
                {format}
                {r.fileSize ? ` · ${formatBytes(r.fileSize)}` : ''}
              </div>
            ) : null}
          </div>
          <StatusPill status={r.status} />
        </div>

        <Field label={t('library.fields.name')} required htmlFor={nameId}>
          <InputText
            id={nameId}
            value={form.name}
            onChange={(e) => setF('name', e.target.value)}
            className="w-full"
            style={{ width: '100%' }}
          />
        </Field>

        <Field label={t('library.fields.category')} htmlFor={catId}>
          <InputText
            id={catId}
            value={form.category}
            onChange={(e) => setF('category', e.target.value)}
            placeholder={t('library.fields.categoryPlaceholder')}
            list={catListId}
            className="w-full"
            style={{ width: '100%' }}
          />
          <datalist id={catListId}>
            {Object.keys(CATEGORY_COLORS).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>

        <Field label={t('library.fields.description')} htmlFor={descId}>
          <InputTextarea
            id={descId}
            value={form.description}
            onChange={(e) => setF('description', e.target.value)}
            rows={2}
            style={{ width: '100%', resize: 'none' }}
          />
        </Field>

        {r.type === 'link' ? (
          <Field label={t('library.fields.url')} htmlFor={urlId}>
            <InputText
              id={urlId}
              type="url"
              value={form.url}
              onChange={(e) => setF('url', e.target.value)}
              className="w-full"
              style={{ width: '100%' }}
            />
          </Field>
        ) : null}

        <Field label={t('library.fields.tags')}>
          <TagField
            value={form.tags}
            onChange={(tags) => setF('tags', tags)}
            placeholder={t('library.fields.tagsPlaceholder')}
            ariaLabel={t('library.fields.tags')}
          />
        </Field>

        <div
          style={{
            display: 'flex',
            gap: 10,
            justifyContent: 'flex-end',
            paddingTop: 6,
            borderTop: '1px solid var(--lib-border)',
            marginTop: 2,
          }}
        >
          <Button label={t('library.actions.cancel')} outlined size="small" onClick={close} disabled={busy} />
          <Button
            label={t('library.actions.saveChanges')}
            icon="pi pi-check"
            size="small"
            onClick={save}
            disabled={busy || !form.name.trim()}
          />
        </div>
      </div>
    </Modal>
  );
}
