// Template: detail-page TAB for a 1-N CHILD entity of a composite module.
// Save to: apps/web/src/app/(dashboard)/{{parents}}/[id]/tabs/{{Child}}sTab.tsx
// Modeled on apps/web/src/app/(dashboard)/beneficiaries/[id]/tabs/FormsTab.tsx.
//
// Self-contained: the fetch wrappers are inlined so the tab has no extra file
// dependency. Refine field rendering after scaffolding (the generated inputs are
// plain text inputs — swap to Calendar/Dropdown/etc. as the field types warrant).
//
// Placeholders:
//   {{Parent}}/{{parent}}/{{parents}}   parent casing
//   {{Child}}/{{child}}                 child casing
//   {{childKebab}}                      url segment (e.g. family-members)
//   {{childI18n}}                       i18n namespace (e.g. students.familyMembers)
//   {{childIcon}}                       PrimeIcons class for the tab (e.g. pi pi-id-card)
//   {{CHILD_TS_FIELDS}}      `field: T | null;` DTO row-type lines (typed)
//   {{CHILD_FORM_TYPE}}      `field: string;` form-type lines (the form is string-backed)
//   {{CHILD_FORM_INIT}}      `field: '',` empty-form lines
//   {{CHILD_FORM_TO_PAYLOAD}} `field: <coercion>,` — string form → typed API payload
//   {{CHILD_DTO_TO_FORM}}    `field: r.field == null ? '' : String(r.field),`
//   {{CHILD_FORM_INPUTS}}    generated <label/><InputText/> blocks (string-bound)
//   {{CHILD_PRIMARY}}        expression for the row title (e.g. `${r.firstName} ${r.lastName}`)
//   {{CHILD_SECONDARY}}      expression for the row subtitle
//
// The form holds strings (text inputs); `toPayload` coerces to the typed shape the
// API expects (number/Date/boolean/json). Swap inputs to Calendar/Dropdown/etc.
// per field type after scaffolding.
'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { EmptyState } from '@/components/EmptyState';

interface {{Child}}Dto {
  id: string;
  {{CHILD_TS_FIELDS}}
  createdAt: string;
}
// The form is string-backed (every input is text); `toPayload` coerces to the
// typed shape the API validates.
type {{Child}}Form = {
  {{CHILD_FORM_TYPE}}
};

const EMPTY_FORM: {{Child}}Form = {
  {{CHILD_FORM_INIT}}
};

function toPayload(f: {{Child}}Form) {
  return {
    {{CHILD_FORM_TO_PAYLOAD}}
  };
}
type {{Child}}Payload = ReturnType<typeof toPayload>;

function toForm(r: {{Child}}Dto): {{Child}}Form {
  return {
    {{CHILD_DTO_TO_FORM}}
  };
}

const base = ({{parent}}Id: string) => `/api/{{parents}}/${{{parent}}Id}/{{childKebab}}`;

async function list{{Child}}s({{parent}}Id: string): Promise<{{Child}}Dto[]> {
  const res = await fetch(base({{parent}}Id), { credentials: 'same-origin' });
  if (!res.ok) throw new Error('fetch_failed');
  const data = (await res.json()) as { rows: {{Child}}Dto[] };
  return data.rows;
}
async function create{{Child}}({{parent}}Id: string, body: {{Child}}Payload): Promise<void> {
  const res = await fetch(base({{parent}}Id), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('create_failed');
}
async function update{{Child}}({{parent}}Id: string, id: string, body: {{Child}}Payload): Promise<void> {
  const res = await fetch(`${base({{parent}}Id)}/${id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('update_failed');
}
async function delete{{Child}}({{parent}}Id: string, id: string): Promise<void> {
  const res = await fetch(`${base({{parent}}Id)}/${id}`, { method: 'DELETE', credentials: 'same-origin' });
  if (!res.ok) throw new Error('delete_failed');
}

export function {{Child}}sTab({ {{parent}}Id }: { {{parent}}Id: string }) {
  const t = useTranslations('{{childI18n}}');
  const toast = useToast();
  const [items, setItems] = useState<{{Child}}Dto[] | null>(null);
  const [form, setForm] = useState<{{Child}}Form>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{{Child}}Dto | null>(null);

  const load = useCallback(() => {
    list{{Child}}s({{parent}}Id).then(setItems).catch(() => setItems([]));
  }, [{{parent}}Id]);
  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setForm(EMPTY_FORM); setEditingId(null); setOpen(true); };
  const openEdit = (r: {{Child}}Dto) => {
    setForm(toForm(r)); setEditingId(r.id); setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = toPayload(form);
      if (editingId) await update{{Child}}({{parent}}Id, editingId, payload);
      else await create{{Child}}({{parent}}Id, payload);
      setOpen(false);
      toast.success(t('saved'));
      load();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    try { await delete{{Child}}({{parent}}Id, confirmDelete.id); toast.success(t('deleted')); load(); }
    catch { toast.error(t('actionFailed')); }
    finally { setConfirmDelete(null); }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        <Button label={t('add')} icon="pi pi-plus" onClick={openCreate} />
      </div>

      {items === null ? (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon="{{childIcon}}"
          title={t('emptyTitle')}
          description={t('emptyBody')}
          action={<Button label={t('add')} icon="pi pi-plus" outlined onClick={openCreate} />}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((r) => (
            <div key={r.id} className="flex items-center gap-3.5 rounded-lg border border-[var(--color-border)] bg-white px-4 py-3.5">
              <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-lg bg-[#eef2ff] text-[#4f46e5]">
                <i className="{{childIcon}}" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{{CHILD_PRIMARY}}</div>
                <div className="mt-0.5 text-[12.5px] text-[var(--color-muted)]">{{CHILD_SECONDARY}}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button text rounded size="small" icon="pi pi-pencil" title={t('edit')} aria-label={t('edit')} onClick={() => openEdit(r)} />
                <Button text rounded size="small" severity="danger" icon="pi pi-trash" title={t('delete')} aria-label={t('delete')} onClick={() => setConfirmDelete(r)} />
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        visible={open}
        onHide={() => setOpen(false)}
        header={editingId ? t('editTitle') : t('addTitle')}
        style={{ width: '32rem' }}
        breakpoints={{ '640px': '95vw' }}
        footer={
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setOpen(false)} disabled={busy} />
            <Button label={t('save')} icon="pi pi-check" loading={busy} onClick={save} />
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {{CHILD_FORM_INPUTS}}
        </div>
      </Dialog>

      <Dialog
        visible={!!confirmDelete}
        onHide={() => setConfirmDelete(null)}
        header={t('deleteTitle')}
        style={{ width: '28rem' }}
        breakpoints={{ '640px': '95vw' }}
        footer={
          <div className="flex justify-end gap-2">
            <Button label={t('cancel')} severity="secondary" outlined onClick={() => setConfirmDelete(null)} />
            <Button label={t('delete')} severity="danger" icon="pi pi-trash" onClick={doDelete} />
          </div>
        }
      >
        <p className="m-0 text-sm text-[var(--color-muted)]">{t('deleteBody')}</p>
      </Dialog>
    </div>
  );
}
