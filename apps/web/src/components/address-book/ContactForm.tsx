'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Chips } from 'primereact/chips';
import { Checkbox } from 'primereact/checkbox';
import { Calendar } from 'primereact/calendar';
import { Dropdown } from 'primereact/dropdown';
import { ProgressBar } from 'primereact/progressbar';
import { Steps } from 'primereact/steps';
import {
  createContact,
  updateContact,
  type Contact,
  type CreateContactInput,
} from '@/lib/api/address-book';
import { computeCompleteness } from '@/lib/contact-completeness';
import { ApiError } from '@/lib/api/client';

interface Props {
  /** Existing contact to edit; omit for create. */
  initial?: Contact;
  /** Called with the saved contact after a successful save. */
  onSave?: (c: Contact) => void;
  /** Called when the user cancels. */
  onCancel?: () => void;
  /** Expose dirty state so the host modal can wire the discard-changes guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Null-safe trimmed string equality (treats `''` and untrimmed-whitespace as equal). */
function strEq(a: string, b: string): boolean {
  return a.trim() === b.trim();
}

/** Shallow-by-value comparison of two string arrays (length + each element). */
function arrEq(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Null-safe ISO-string equality for `Date | null` values. */
function dateEq(a: Date | null, b: Date | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.toISOString() === b.toISOString();
}

const CONTACT_TYPE_OPTIONS = [
  { label: 'Cliente', value: 'cliente' },
  { label: 'Proveedor', value: 'proveedor' },
  { label: 'Aliado', value: 'aliado' },
  { label: 'Consultor', value: 'consultor' },
  { label: 'Inversor', value: 'inversor' },
  { label: 'Freelance', value: 'freelance' },
];

const LANGUAGE_OPTIONS = [
  { label: 'Español', value: 'es' },
  { label: 'English', value: 'en' },
  { label: 'Català', value: 'ca' },
  { label: 'Français', value: 'fr' },
  { label: 'Português', value: 'pt' },
  { label: 'Deutsch', value: 'de' },
  { label: 'Italiano', value: 'it' },
  { label: 'العربية', value: 'ar' },
  { label: '中文', value: 'zh' },
];

export function ContactForm({ initial, onSave, onCancel, onDirtyChange }: Props) {
  const router = useRouter();
  const t = useTranslations('contactForm');

  const initEmails = Array.isArray(initial?.emails) ? (initial.emails as string[]) : initial?.email ? [initial.email] : [];
  const initPhones = Array.isArray(initial?.phones) ? (initial.phones as string[]) : initial?.phone ? [initial.phone] : [];
  const initTags = Array.isArray(initial?.tags) ? (initial.tags as string[]) : [];

  const initialForm = useMemo(
    () => ({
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
      consentDate: initial?.consentDate ? new Date(initial.consentDate) : (null as Date | null),
      followUpAt: initial?.followUpAt ? new Date(initial.followUpAt) : (null as Date | null),
    }),
    [initial],
  );
  const initialEmails = useMemo(() => initEmails, [initEmails]);
  const initialPhones = useMemo(() => initPhones, [initPhones]);
  const initialTags = useMemo(() => initTags, [initTags]);

  const [form, setForm] = useState(initialForm);
  const [emails, setEmails] = useState<string[]>(initEmails);
  const [phones, setPhones] = useState<string[]>(initPhones);
  const [tags, setTags] = useState<string[]>(initTags);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(false);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => { setActiveStep(0); setError(null); }, [initial]);

  const STEPS = [
    { label: t('steps.basicData') },
    { label: t('steps.contact') },
    { label: t('steps.tags') },
    { label: t('steps.notes') },
    { label: t('steps.preferences') },
  ];

  const completeness = computeCompleteness({
    email: emails[0] ?? null,
    phone: phones[0] ?? null,
    organization: form.organization || null,
    address: form.address || null,
    contactTypeCt: form.contactTypeCt || null,
    jobCt: form.jobCt || null,
    notes: form.notes || null,
    tags,
    consentGiven: form.consentGiven,
    languagePref: form.languagePref || null,
  });
  const pctColor = completeness >= 80 ? '#22a06b' : completeness >= 50 ? '#d68800' : '#e24c4c';

  const dirty =
    !savedSnapshot &&
    (!strEq(form.firstName, initialForm.firstName) ||
      !strEq(form.lastName, initialForm.lastName) ||
      !strEq(form.organization, initialForm.organization) ||
      !strEq(form.contactTypeCt, initialForm.contactTypeCt) ||
      !strEq(form.jobCt, initialForm.jobCt) ||
      !strEq(form.address, initialForm.address) ||
      !strEq(form.notes, initialForm.notes) ||
      !strEq(form.languagePref, initialForm.languagePref) ||
      !strEq(form.accessibilityNotes, initialForm.accessibilityNotes) ||
      form.consentGiven !== initialForm.consentGiven ||
      !dateEq(form.consentDate, initialForm.consentDate) ||
      !dateEq(form.followUpAt, initialForm.followUpAt) ||
      !arrEq(emails, initialEmails) ||
      !arrEq(phones, initialPhones) ||
      !arrEq(tags, initialTags));

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.firstName.trim()) {
      setError(t('errors.firstNameRequired'));
      setActiveStep(0);
      return;
    }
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
      setSavedSnapshot(true);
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
  const isLastStep = activeStep === STEPS.length - 1;

  return (
    <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Completeness bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0 4px' }}>
        <span style={{ fontSize: 12, color: 'var(--color-muted)', fontWeight: 500, flexShrink: 0 }}>
          {t('completeness')}
        </span>
        <div style={{ flex: 1 }}>
          <ProgressBar value={completeness} showValue={false} style={{ height: 6 }} color={pctColor} />
        </div>
        <span style={{ fontSize: 13, fontWeight: 700, color: pctColor, flexShrink: 0, minWidth: 36, textAlign: 'right' }}>
          {completeness}%
        </span>
      </div>

      {/* Steps header */}
      <Steps model={STEPS} activeIndex={activeStep} onSelect={(e) => setActiveStep(e.index)} style={{ marginBottom: 4 }} />

      {/* Step content */}
      <div style={{ minHeight: '20rem', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {activeStep === 0 && (
          <>
            <div style={ROW}>
              <Field label={t('fields.firstName')} required>
                <InputText value={form.firstName} onChange={(e) => set('firstName', e.target.value)} style={{ width: '100%' }} autoFocus />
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
                <Dropdown
                  value={form.contactTypeCt}
                  onChange={(e) => set('contactTypeCt', e.value as string)}
                  options={CONTACT_TYPE_OPTIONS}
                  placeholder={t('placeholders.contactType')}
                  style={{ width: '100%' }}
                  showClear
                />
              </Field>
            </div>
          </>
        )}

        {activeStep === 1 && (
          <>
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
            <Field label={t('fields.address')}>
              <InputTextarea
                value={form.address}
                onChange={(e) => set('address', e.target.value)}
                rows={3}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </Field>
          </>
        )}

        {activeStep === 2 && (
          <Field label={t('fields.tags')}>
            <Chips
              value={tags}
              onChange={(e) => setTags((e.value ?? []) as string[])}
              placeholder={t('placeholders.tag')}
              style={{ width: '100%' }}
            />
          </Field>
        )}

        {activeStep === 3 && (
          <>
            <Field label={t('fields.notes')}>
              <InputTextarea
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                rows={5}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </Field>
            <Field label={t('fields.accessibilityNotes')}>
              <InputTextarea
                value={form.accessibilityNotes}
                onChange={(e) => set('accessibilityNotes', e.target.value)}
                rows={3}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </Field>
          </>
        )}

        {activeStep === 4 && (
          <>
            <div style={ROW}>
              <Field label={t('fields.languagePref')}>
                <Dropdown
                  value={form.languagePref}
                  onChange={(e) => set('languagePref', e.value as string)}
                  options={LANGUAGE_OPTIONS}
                  placeholder={t('placeholders.languagePref')}
                  style={{ width: '100%' }}
                  showClear
                />
              </Field>
              <Field label={t('fields.followUpDate')}>
                <Calendar
                  value={form.followUpAt}
                  onChange={(e) => set('followUpAt', e.value as Date | null)}
                  dateFormat="yy-mm-dd"
                  showButtonBar
                  style={{ width: '100%' }}
                />
              </Field>
            </div>
            <div style={{
              padding: '14px 18px',
              background: 'var(--color-bg)',
              border: '1px solid var(--color-border)',
              borderRadius: 8,
              display: 'flex', flexDirection: 'column', gap: 12,
            }}>
              <p style={{ margin: 0, fontWeight: 600 }}>
                <i className="pi pi-shield" style={{ marginRight: 8, color: 'var(--color-primary)' }} />
                {t('consent.gdprTitle')}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Checkbox
                  inputId="consent-given"
                  checked={form.consentGiven}
                  onChange={(e) => set('consentGiven', e.checked ?? false)}
                />
                <label htmlFor="consent-given" style={{ fontSize: 13, cursor: 'pointer' }}>
                  {t('consent.label')}
                </label>
              </div>
              {form.consentGiven && (
                <Field label={t('fields.consentDate')}>
                  <Calendar
                    value={form.consentDate}
                    onChange={(e) => set('consentDate', e.value as Date | null)}
                    dateFormat="yy-mm-dd"
                    showButtonBar
                    style={{ width: '100%', maxWidth: 240 }}
                  />
                </Field>
              )}
            </div>
          </>
        )}
      </div>

      {error && (
        <p style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '8px 12px', margin: 0 }}>
          {error}
        </p>
      )}

      {/* Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTop: '1px solid var(--color-border)' }}>
        <Button
          type="button"
          label={activeStep > 0 ? t('actions.previousStep') : t('actions.cancel')}
          icon={activeStep > 0 ? 'pi pi-arrow-left' : 'pi pi-times'}
          severity="secondary"
          outlined
          onClick={() => activeStep > 0 ? setActiveStep((s) => s - 1) : onCancel?.()}
          disabled={busy}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          {!isLastStep && (
            <Button
              type="button"
              label={t('actions.nextStep')}
              icon="pi pi-arrow-right"
              iconPos="right"
              onClick={() => setActiveStep((s) => s + 1)}
              severity="secondary"
            />
          )}
          <Button
            type="submit"
            label={busy ? t('actions.saving') : isEdit ? t('actions.saveChanges') : t('actions.createContact')}
            icon={isEdit ? 'pi pi-save' : 'pi pi-check'}
            loading={busy}
          />
        </div>
      </div>
    </form>
  );
}

function Field({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, fontSize: 13, color: 'var(--color-muted)', fontWeight: 500 }}>
      {label}{required && <span style={{ color: '#dc2626' }}> *</span>}
      {children}
    </label>
  );
}

const ROW: React.CSSProperties = { display: 'flex', gap: 12, flexWrap: 'wrap' };
