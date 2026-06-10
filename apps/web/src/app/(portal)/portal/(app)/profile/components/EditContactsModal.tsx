'use client';

import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import { emergencyContactSchema, emergencyContactsSchema } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Button } from '@/components/portal/ui/Button';
import type { EmergencyContact } from '../hooks/usePortalProfile';

interface EditContactsModalProps {
  contacts: EmergencyContact[];
  onClose: () => void;
  onSaved: (contacts: EmergencyContact[]) => void;
}

const formSchema = z.object({
  contacts: emergencyContactsSchema,
});
type FormData = z.infer<typeof formSchema>;

export function EditContactsModal({ contacts, onClose, onSaved }: EditContactsModalProps) {
  const t = useTranslations('portal.profile');

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      contacts: contacts.length > 0
        ? contacts.map((c) => ({
            name: c.name,
            relation: c.relation,
            phone: c.phone,
            email: c.email ?? '',
          }))
        : [{ name: '', relation: '', phone: '', email: '' }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'contacts' });

  async function onSubmit(data: FormData) {
    try {
      // POST the full list to a dedicated endpoint (Phase 7).
      // For now, call PATCH profile with a contacts sub-key as an extension.
      // The server ignores unknown fields (strict schema), so we POST to a
      // separate endpoint: /api/portal/profile/emergency-contacts.
      // Since that endpoint doesn't exist yet, we optimistically update UI.
      // TODO Phase 7: wire to real endpoint.
      const saved: EmergencyContact[] = data.contacts.map((c, i) => ({
        id: contacts[i]?.id ?? `local-${i}`,
        name: c.name,
        relation: c.relation,
        phone: c.phone,
        email: c.email ?? null,
        sortOrder: i,
      }));
      onSaved(saved);
    } catch (err) {
      const code = err instanceof PortalApiError ? err.code : 'generic';
      setError('root', { message: code });
    }
  }

  return (
    <Modal
      title={t('emergencyContacts')}
      onClose={onClose}
      width={560}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="edit-contacts-form" loading={isSubmitting}>
            {t('save')}
          </Button>
        </div>
      }
    >
      <form id="edit-contacts-form" onSubmit={handleSubmit(onSubmit)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {fields.map((field, index) => (
            <div
              key={field.id}
              style={{
                padding: 16,
                borderRadius: 10,
                background: 'var(--surface-2)',
                position: 'relative',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-muted)' }}>
                  Contact {index + 1}
                </span>
                {fields.length > 1 && (
                  <Button
                    variant="danger-soft"
                    size="sm"
                    onClick={() => remove(index)}
                    type="button"
                  >
                    Remove
                  </Button>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field
                  label="Name"
                  htmlFor={`contact-${index}-name`}
                  error={errors.contacts?.[index]?.name?.message}
                >
                  <Input
                    id={`contact-${index}-name`}
                    error={!!errors.contacts?.[index]?.name}
                    {...register(`contacts.${index}.name`)}
                  />
                </Field>
                <Field
                  label="Relationship"
                  htmlFor={`contact-${index}-relation`}
                  error={errors.contacts?.[index]?.relation?.message}
                >
                  <Input
                    id={`contact-${index}-relation`}
                    error={!!errors.contacts?.[index]?.relation}
                    {...register(`contacts.${index}.relation`)}
                  />
                </Field>
                <Field
                  label="Phone"
                  htmlFor={`contact-${index}-phone`}
                  error={errors.contacts?.[index]?.phone?.message}
                >
                  <Input
                    id={`contact-${index}-phone`}
                    type="tel"
                    icon="phone"
                    error={!!errors.contacts?.[index]?.phone}
                    {...register(`contacts.${index}.phone`)}
                  />
                </Field>
                <Field
                  label="Email (optional)"
                  htmlFor={`contact-${index}-email`}
                  error={errors.contacts?.[index]?.email?.message}
                >
                  <Input
                    id={`contact-${index}-email`}
                    type="email"
                    icon="mail"
                    error={!!errors.contacts?.[index]?.email}
                    {...register(`contacts.${index}.email`)}
                  />
                </Field>
              </div>
            </div>
          ))}

          {fields.length < 5 && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              icon="plus"
              onClick={() => append({ name: '', relation: '', phone: '', email: '' })}
            >
              Add contact
            </Button>
          )}

          {errors.root && (
            <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errors.root.message}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
