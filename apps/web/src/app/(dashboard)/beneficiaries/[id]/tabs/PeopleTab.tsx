'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { Checkbox } from 'primereact/checkbox';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/context/ToastContext';
import { useCatalogs } from '@/hooks/useCatalogs';
import {
  deleteContact,
  listContacts,
  upsertContact,
  type Contact,
  type ContactInput,
} from '@/lib/api/beneficiary-contact';

// ─── Form schema (mirrors contactUpsertSchema server-side) ────────────────────

const contactSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  relationship: z.string().min(1).max(50),
  primaryContact: z.boolean().default(false),
  phone: z.string().max(50).nullable().optional(),
  email: z.string().email().max(100).nullable().optional().or(z.literal('')).transform((v) => v || null),
  notes: z.string().max(20000).nullable().optional(),
});

type ContactFormValues = z.infer<typeof contactSchema>;

// ─── Upsert modal ─────────────────────────────────────────────────────────────

interface UpsertContactModalProps {
  beneficiaryId: string;
  contact: Contact | null; // null = create
  relationshipOptions: Array<{ value: string; label: string }>;
  onSaved: () => void;
  onClose: () => void;
}

function UpsertContactModal({
  beneficiaryId,
  contact,
  relationshipOptions,
  onSaved,
  onClose,
}: UpsertContactModalProps) {
  const t = useTranslations('beneficiaries.people');
  const toast = useToast();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      firstName: contact?.firstName ?? '',
      lastName: contact?.lastName ?? '',
      relationship: contact?.relationship ?? '',
      primaryContact: contact?.primaryContact ?? false,
      phone: contact?.phone ?? null,
      email: contact?.email ?? null,
      notes: contact?.notes ?? null,
    },
  });

  const onSubmit = async (values: ContactFormValues) => {
    try {
      const input: ContactInput = {
        firstName: values.firstName,
        lastName: values.lastName,
        relationship: values.relationship,
        primaryContact: values.primaryContact,
        phone: values.phone ?? null,
        email: values.email ?? null,
        notes: values.notes ?? null,
      };
      await upsertContact(beneficiaryId, input, contact?.id);
      toast.success(contact ? t('updated') : t('created'));
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('saveFailed'));
    }
  };

  const fieldErr = (msg: string | undefined) =>
    msg ? <p className="mt-1 text-xs text-red-600">{msg}</p> : null;

  return (
    <Dialog
      visible
      onHide={onClose}
      header={contact ? t('editTitle') : t('addTitle')}
      style={{ width: '480px' }}
      modal
      dismissableMask
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="flex flex-col gap-4 p-1">
          {/* Row: first + last name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
                {t('firstName')} *
              </label>
              <InputText {...register('firstName')} className="w-full" autoFocus />
              {fieldErr(errors.firstName?.message)}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
                {t('lastName')} *
              </label>
              <InputText {...register('lastName')} className="w-full" />
              {fieldErr(errors.lastName?.message)}
            </div>
          </div>

          {/* Relationship */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
              {t('relationship')} *
            </label>
            <Controller
              name="relationship"
              control={control}
              render={({ field }) => (
                <Dropdown
                  {...field}
                  options={relationshipOptions}
                  optionLabel="label"
                  optionValue="value"
                  placeholder={t('selectRelationship')}
                  className="w-full"
                />
              )}
            />
            {fieldErr(errors.relationship?.message)}
          </div>

          {/* Primary contact checkbox */}
          <div className="flex items-center gap-2">
            <Controller
              name="primaryContact"
              control={control}
              render={({ field }) => (
                <Checkbox
                  inputId="primaryContact"
                  checked={field.value}
                  onChange={(e) => field.onChange(e.checked)}
                />
              )}
            />
            <label htmlFor="primaryContact" className="text-sm font-medium cursor-pointer">
              {t('primaryContact')}
            </label>
          </div>

          {/* Phone + email */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
                {t('phone')}
              </label>
              <InputText {...register('phone')} className="w-full" />
              {fieldErr(errors.phone?.message)}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
                {t('email')}
              </label>
              <InputText {...register('email')} type="email" className="w-full" />
              {fieldErr(errors.email?.message)}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
              {t('notes')}
            </label>
            <InputTextarea {...register('notes')} rows={3} className="w-full" autoResize />
            {fieldErr(errors.notes?.message)}
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              label={t('cancel')}
              severity="secondary"
              outlined
              onClick={onClose}
              disabled={isSubmitting}
            />
            <Button
              type="submit"
              label={isSubmitting ? t('saving') : t('save')}
              loading={isSubmitting}
            />
          </div>
        </div>
      </form>
    </Dialog>
  );
}

// ─── Main tab ─────────────────────────────────────────────────────────────────

interface Props {
  beneficiaryId: string;
  canWrite: boolean;
}

export function PeopleTab({ beneficiaryId, canWrite }: Props) {
  const t = useTranslations('beneficiaries.people');
  const locale = useLocale();
  const { success: toastSuccess, error: toastError } = useToast();

  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [modalContact, setModalContact] = useState<Contact | null | undefined>(undefined);
  // undefined = modal closed, null = create mode, Contact = edit mode
  const modalOpen = modalContact !== undefined;

  // Load CONTACT_RELATIONSHIP catalog
  const { byCode: catalogs } = useCatalogs(['CONTACT_RELATIONSHIP']);
  const relationshipOptions = useMemo(() => {
    const items = catalogs['CONTACT_RELATIONSHIP'] ?? [];
    return items.map((it) => ({
      value: it.code,
      label: (it.labelTranslations as Record<string, string> | null)?.[locale] ?? it.label ?? it.code,
    }));
  }, [catalogs, locale]);

  const relationshipLabel = useCallback(
    (code: string): string => {
      const opt = relationshipOptions.find((o) => o.value === code);
      return opt?.label ?? code;
    },
    [relationshipOptions],
  );

  const reload = useCallback(async () => {
    try {
      setContacts(await listContacts(beneficiaryId));
    } catch (err) {
      toastError(err instanceof Error ? err.message : t('loadFailed'));
      setContacts((prev) => prev ?? []);
    }
  }, [beneficiaryId, toastError, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleDelete = async (contact: Contact) => {
    if (!confirm(t('confirmDelete', { name: `${contact.firstName} ${contact.lastName}` }))) return;
    try {
      await deleteContact(beneficiaryId, contact.id);
      toastSuccess(t('deleted'));
      await reload();
    } catch (err) {
      toastError(err instanceof Error ? err.message : t('deleteFailed'));
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
        </div>
        {canWrite && (
          <Button
            label={t('add')}
            icon="pi pi-plus"
            size="small"
            onClick={() => setModalContact(null)}
          />
        )}
      </div>

      {/* Loading */}
      {contacts === null && (
        <p className="text-sm text-[var(--color-muted)]">{t('loading')}</p>
      )}

      {/* Empty */}
      {contacts !== null && contacts.length === 0 && (
        <EmptyState
          icon="pi pi-users"
          title={t('emptyTitle')}
          description={t('emptyDesc')}
        />
      )}

      {/* Contact cards */}
      {contacts !== null && contacts.length > 0 && (
        <div className="flex flex-col gap-3">
          {contacts.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                {/* Avatar initial */}
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--color-primary-soft,#eff4ff)] text-[15px] font-bold text-[var(--color-primary)]">
                  {c.firstName.charAt(0).toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[15px]">
                      {c.firstName} {c.lastName}
                    </span>
                    {c.primaryContact && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft,#eff4ff)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
                        <i className="pi pi-star-fill text-[9px]" aria-hidden />
                        {t('primaryBadge')}
                      </span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--color-muted)]">
                    <span className="flex items-center gap-1.5">
                      <i className="pi pi-tag text-[11px]" aria-hidden />
                      {relationshipLabel(c.relationship)}
                    </span>
                    {c.phone && (
                      <span className="flex items-center gap-1.5">
                        <i className="pi pi-phone text-[11px]" aria-hidden />
                        {c.phone}
                      </span>
                    )}
                    {c.email && (
                      <span className="flex items-center gap-1.5">
                        <i className="pi pi-envelope text-[11px]" aria-hidden />
                        {c.email}
                      </span>
                    )}
                  </div>

                  {c.notes && (
                    <p className="mt-2 text-[12.5px] text-[var(--color-fg-2,#334155)] italic leading-relaxed">
                      {c.notes}
                    </p>
                  )}
                </div>

                {/* Actions */}
                {canWrite && (
                  <div className="flex gap-1 shrink-0">
                    <Button
                      icon="pi pi-pencil"
                      size="small"
                      text
                      severity="secondary"
                      aria-label={t('editAriaLabel', { name: `${c.firstName} ${c.lastName}` })}
                      onClick={() => setModalContact(c)}
                    />
                    <Button
                      icon="pi pi-trash"
                      size="small"
                      text
                      severity="danger"
                      aria-label={t('deleteAriaLabel', { name: `${c.firstName} ${c.lastName}` })}
                      onClick={() => handleDelete(c)}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upsert modal */}
      {modalOpen && (
        <UpsertContactModal
          beneficiaryId={beneficiaryId}
          contact={modalContact ?? null}
          relationshipOptions={relationshipOptions}
          onSaved={async () => {
            setModalContact(undefined);
            await reload();
          }}
          onClose={() => setModalContact(undefined)}
        />
      )}
    </div>
  );
}
