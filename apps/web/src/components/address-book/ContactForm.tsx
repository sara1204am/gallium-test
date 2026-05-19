'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Chips } from 'primereact/chips';
import { Checkbox } from 'primereact/checkbox';
import { Calendar } from 'primereact/calendar';
import {
  createContact,
  updateContact,
  type Contact,
  type CreateContactInput,
} from '@/lib/api/address-book';
import { ApiError } from '@/lib/api/client';

interface Props {
  /** Existing contact to edit; omit for create. */
  initial?: Contact;
  /** Called with the saved contact after a successful save. */
  onSave?: (c: Contact) => void;
  /** Called when the user cancels. */
  onCancel?: () => void;
}

export function ContactForm({ initial, onSave, onCancel }: Props) {
  const router = useRouter();
  const t = useTranslations('contactForm');

  const initEmails = Array.isArray(initial?.emails) ? (initial.emails as string[]) : initial?.email ? [initial.email] : [];
  const initPhones = Array.isArray(initial?.phones) ? (initial.phones as string[]) : initial?.phone ? [initial.phone] : [];
  const initTags = Array.isArray(initial?.tags) ? (initial.tags as string[]) : [];

  const [form, setForm] = useState({
    firstName: initial?.firstName ?? '',
    lastName: initial?.lastName ?? '',
    organization: initial?.organization ?? '',
    contactTypeCt: initial?.contactTypeCt ?? '',
    jobCt: initial?.jobCt ?? '',
    address: initial?.address ?? '',
    notes: initial?.notes ?? '',
    languagePref: initial?.languagePref ?? '',
    accessibilityNotes: initial?.accessibilityNotes ?? '',
    consentGiven: initial?.consentGiven ?? false,
    consentDate: initial?.consentDate ? new Date(initial.consentDate) : null as Date | null,
    followUpAt: initial?.followUpAt ? new Date(initial.followUpAt) : null as Date | null,
  });
  const [emails, setEmails] = useState<string[]>(initEmails);
  const [phones, setPhones] = useState<string[]>(initPhones);
  const [tags, setTags] = useState<string[]>(initTags);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.firstName.trim()) { setError(t('errors.firstNameRequired')); return; }
    setBusy(true);
    setError(null);
    try {
      const input: CreateContactInput = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(form.organization ? { organization: form.organization } : {}),
        ...(form.contactTypeCt ? { contactTypeCt: form.contactTypeCt } : {}),
        ...(form.jobCt ? { jobCt: form.jobCt } : {}),
        ...(form.address ? { address: form.address } : {}),
        ...(form.notes ? { notes: form.notes } : {}),
        ...(form.languagePref ? { languagePref: form.languagePref } : {}),
        ...(form.accessibilityNotes ? { accessibilityNotes: form.accessibilityNotes } : {}),
        consentGiven: form.consentGiven,
        ...(form.consentDate ? { consentDate: form.consentDate.toISOString() } : {}),
        emails,
        phones,
        tags,
        ...(emails[0] ? { email: emails[0] } : {}),
        ...(phones[0] ? { phone: phones[0] } : {}),
      };
      const result = initial ? await updateContact(initial.id, input) : await createContact(input);
      if (onSave) {
        onSave(result);
      } else {
        router.push(`/address-book/${result.id}`);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
      setBusy(false);
    }
  }

  const isEdit = !!initial;

  return (
    <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={ROW}>
        <Field label={t('fields.firstName')}>
          <InputText value={form.firstName} onChange={(e) => set('firstName', e.target.value)} required style={{ width: '100%' }} />
        </Field>
        <Field label={t('fields.lastName')}>
          <InputText value={form.lastName} onChange={(e) => set('lastName', e.target.value)} style={{ width: '100%' }} />
        </Field>
      </div>

      <div style={ROW}>
        <Field label={t('fields.organization')}>
          <InputText value={form.organization} onChange={(e) => set('organization', e.target.value)} style={{ width: '100%' }} />
        </Field>
        <Field label={t('fields.jobTitle')}>
          <InputText value={form.jobCt} onChange={(e) => set('jobCt', e.target.value)} style={{ width: '100%' }} />
        </Field>
      </div>

      <div style={ROW}>
        <Field label={t('fields.contactType')}>
          <InputText value={form.contactTypeCt} onChange={(e) => set('contactTypeCt', e.target.value)} placeholder={t('placeholders.contactType')} style={{ width: '100%' }} />
        </Field>
        <Field label={t('fields.languagePref')}>
          <InputText value={form.languagePref} onChange={(e) => set('languagePref', e.target.value)} placeholder={t('placeholders.languagePref')} style={{ width: '100%' }} />
        </Field>
      </div>

      <Field label={t('fields.emailAddresses')}>
        <Chips
          value={emails}
          onChange={(e) => setEmails((e.value ?? []) as string[])}
          placeholder={t('placeholders.email')}
          style={{ width: '100%' }}
        />
      </Field>

      <Field label={t('fields.phoneNumbers')}>
        <Chips
          value={phones}
          onChange={(e) => setPhones((e.value ?? []) as string[])}
          placeholder={t('placeholders.phone')}
          style={{ width: '100%' }}
        />
      </Field>

      <Field label={t('fields.tags')}>
        <Chips
          value={tags}
          onChange={(e) => setTags((e.value ?? []) as string[])}
          placeholder={t('placeholders.tag')}
          style={{ width: '100%' }}
        />
      </Field>

      <Field label={t('fields.address')}>
        <InputTextarea
          value={form.address}
          onChange={(e) => set('address', e.target.value)}
          rows={2}
          style={{ width: '100%', resize: 'vertical' }}
        />
      </Field>

      <Field label={t('fields.notes')}>
        <InputTextarea
          value={form.notes}
          onChange={(e) => set('notes', e.target.value)}
          rows={3}
          style={{ width: '100%', resize: 'vertical' }}
        />
      </Field>

      <Field label={t('fields.accessibilityNotes')}>
        <InputTextarea
          value={form.accessibilityNotes}
          onChange={(e) => set('accessibilityNotes', e.target.value)}
          rows={2}
          style={{ width: '100%', resize: 'vertical' }}
        />
      </Field>

      <div style={ROW}>
        <Field label={t('fields.followUpDate')}>
          <Calendar
            value={form.followUpAt}
            onChange={(e) => set('followUpAt', e.value as Date | null)}
            dateFormat="yy-mm-dd"
            showButtonBar
            style={{ width: '100%' }}
          />
        </Field>
        <Field label={t('fields.consentDate')}>
          <Calendar
            value={form.consentDate}
            onChange={(e) => set('consentDate', e.value as Date | null)}
            dateFormat="yy-mm-dd"
            showButtonBar
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Checkbox
          inputId="consent-given"
          checked={form.consentGiven}
          onChange={(e) => set('consentGiven', e.checked ?? false)}
        />
        <label htmlFor="consent-given" style={{ fontSize: 13, cursor: 'pointer' }}>{t('consent.label')}</label>
      </div>

      {error && (
        <p style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '8px 12px', margin: 0 }}>
          {error}
        </p>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 4 }}>
        {onCancel && (
          <Button type="button" label={t('actions.cancel')} severity="secondary" outlined onClick={onCancel} disabled={busy} />
        )}
        <Button type="submit" label={busy ? t('actions.saving') : isEdit ? t('actions.saveChanges') : t('actions.createContact')} loading={busy} />
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, fontSize: 13, color: 'var(--color-muted)', fontWeight: 500 }}>
      {label}
      {children}
    </label>
  );
}

const ROW: React.CSSProperties = { display: 'flex', gap: 12, flexWrap: 'wrap' };
