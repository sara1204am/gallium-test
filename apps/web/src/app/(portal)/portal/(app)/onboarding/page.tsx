'use client';
// Onboarding wizard — 3-step setup flow for new beneficiary portal accounts.
// Step 1: Personal info (name, phone, occupation)
// Step 2: Address (street, city, state, postal code, country)
// Step 3: Emergency contacts (up to 2 contacts; skippable)
//
// On completion: POST /api/portal/onboarding/complete → redirect /portal
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  onboardingCompleteSchema,
  type OnboardingCompleteInput,
  emergencyContactSchema,
} from '@ga10/shared/schemas/portal';
import { portalApi } from '@/lib/api/portal-client';
import { usePortalUser } from '@/hooks/portal/usePortalUser';
import { Button } from '@/components/portal/ui/Button';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Card } from '@/components/portal/ui/Card';

// ── Step-local Zod sub-schemas ────────────────────────────────────────────────

const step1Schema = z.object({
  firstName: z.string().min(1, 'Required'),
  lastName: z.string().min(1, 'Required'),
  phone: z.string().optional().or(z.literal('')),
  occupation: z.string().max(120).optional().or(z.literal('')),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = Pick<
  OnboardingCompleteInput,
  'addressStreet' | 'addressCity' | 'addressState' | 'addressPostalCode' | 'addressCountryCt'
>;
type EmergencyContactValues = z.infer<typeof emergencyContactSchema>;
type Step3Values = { emergencyContacts: EmergencyContactValues[] };

// ── Step indicator ────────────────────────────────────────────────────────────

function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 28 }}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          style={{
            width: i === current ? 24 : 8,
            height: 8,
            borderRadius: 4,
            background: i === current ? 'var(--primary)' : 'var(--border)',
            transition: 'width 250ms, background 250ms',
          }}
        />
      ))}
    </div>
  );
}

// ── Step 1: Personal info ─────────────────────────────────────────────────────

function Step1({
  t,
  onNext,
  initialValues,
}: {
  t: (key: string) => string;
  onNext: (values: Step1Values) => void;
  initialValues?: Partial<Step1Values>;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    defaultValues: {
      firstName: initialValues?.firstName ?? '',
      lastName: initialValues?.lastName ?? '',
      phone: initialValues?.phone ?? '',
      occupation: initialValues?.occupation ?? '',
    },
  });

  return (
    <form onSubmit={handleSubmit(onNext)}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="row" style={{ gap: 12 }}>
          <Field
            label={t('firstName')}
            required
            htmlFor="ob-firstName"
            error={errors.firstName?.message}
          >
            <Input
              id="ob-firstName"
              {...register('firstName')}
              error={!!errors.firstName}
              autoComplete="given-name"
            />
          </Field>
          <Field
            label={t('lastName')}
            required
            htmlFor="ob-lastName"
            error={errors.lastName?.message}
          >
            <Input
              id="ob-lastName"
              {...register('lastName')}
              error={!!errors.lastName}
              autoComplete="family-name"
            />
          </Field>
        </div>
        <Field label={t('phone')} htmlFor="ob-phone" error={errors.phone?.message}>
          <Input
            id="ob-phone"
            type="tel"
            icon="phone"
            {...register('phone')}
            error={!!errors.phone}
            autoComplete="tel"
          />
        </Field>
        <Field label={t('occupation')} htmlFor="ob-occupation" error={errors.occupation?.message}>
          <Input
            id="ob-occupation"
            icon="briefcase"
            {...register('occupation')}
            error={!!errors.occupation}
          />
        </Field>
      </div>
      <div style={{ marginTop: 28 }}>
        <Button type="submit" block iconRight="arrowRight">
          {t('next')}
        </Button>
      </div>
    </form>
  );
}

// ── Step 2: Address ───────────────────────────────────────────────────────────

const step2Schema = z.object({
  addressStreet: z.string().min(1, 'Street is required.').max(255),
  addressCity: z.string().max(100).optional().or(z.literal('')),
  addressState: z.string().max(100).optional().or(z.literal('')),
  addressPostalCode: z.string().max(20).optional().or(z.literal('')),
  addressCountryCt: z.string().max(50).optional().or(z.literal('')),
});

function Step2({
  t,
  onNext,
  onBack,
  initialValues,
}: {
  t: (key: string) => string;
  onNext: (values: Step2Values) => void;
  onBack: () => void;
  initialValues?: Partial<Step2Values>;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    defaultValues: {
      addressStreet: initialValues?.addressStreet ?? '',
      addressCity: initialValues?.addressCity ?? '',
      addressState: initialValues?.addressState ?? '',
      addressPostalCode: initialValues?.addressPostalCode ?? '',
      addressCountryCt: initialValues?.addressCountryCt ?? '',
    },
  });

  return (
    <form onSubmit={handleSubmit(onNext)}>
      <div className="stack" style={{ gap: 16 }}>
        <Field
          label={t('street')}
          required
          htmlFor="ob-street"
          error={errors.addressStreet?.message}
        >
          <Input
            id="ob-street"
            icon="mapPin"
            {...register('addressStreet')}
            error={!!errors.addressStreet}
            autoComplete="street-address"
          />
        </Field>
        <div className="row" style={{ gap: 12 }}>
          <Field label={t('city')} htmlFor="ob-city" error={errors.addressCity?.message}>
            <Input
              id="ob-city"
              {...register('addressCity')}
              error={!!errors.addressCity}
              autoComplete="address-level2"
            />
          </Field>
          <Field label={t('state')} htmlFor="ob-state" error={errors.addressState?.message}>
            <Input
              id="ob-state"
              {...register('addressState')}
              error={!!errors.addressState}
              autoComplete="address-level1"
            />
          </Field>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <Field
            label={t('postalCode')}
            htmlFor="ob-postal"
            error={errors.addressPostalCode?.message}
          >
            <Input
              id="ob-postal"
              {...register('addressPostalCode')}
              error={!!errors.addressPostalCode}
              autoComplete="postal-code"
            />
          </Field>
          <Field label={t('country')} htmlFor="ob-country" error={errors.addressCountryCt?.message}>
            <Input
              id="ob-country"
              {...register('addressCountryCt')}
              error={!!errors.addressCountryCt}
              autoComplete="country-name"
            />
          </Field>
        </div>
      </div>
      <div className="row" style={{ gap: 12, marginTop: 28 }}>
        <Button type="button" variant="secondary" icon="arrowLeft" onClick={onBack}>
          {t('back')}
        </Button>
        <Button type="submit" block iconRight="arrowRight">
          {t('next')}
        </Button>
      </div>
    </form>
  );
}

// ── Step 3: Emergency contacts ────────────────────────────────────────────────

const step3Schema = z.object({
  emergencyContacts: z.array(emergencyContactSchema).max(2),
});

function Step3({
  t,
  onComplete,
  onBack,
  onSkip,
  loading,
}: {
  t: (key: string) => string;
  onComplete: (values: Step3Values) => void;
  onBack: () => void;
  onSkip: () => void;
  loading: boolean;
}) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    defaultValues: {
      emergencyContacts: [{ name: '', relation: '', phone: '', email: '' }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'emergencyContacts',
  });

  return (
    <form onSubmit={handleSubmit(onComplete)}>
      <div className="stack" style={{ gap: 20 }}>
        {fields.map((field, idx) => (
          <div
            key={field.id}
            style={{
              padding: 16,
              borderRadius: 'var(--r-md)',
              border: '1px solid var(--border)',
              position: 'relative',
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fg-tertiary)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: 12,
              }}
            >
              Contact {idx + 1}
            </div>
            {idx > 0 && (
              <button
                type="button"
                onClick={() => remove(idx)}
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--fg-tertiary)',
                  fontSize: 18,
                  lineHeight: 1,
                  padding: 0,
                }}
                aria-label="Remove contact"
              >
                ×
              </button>
            )}
            <div className="stack" style={{ gap: 12 }}>
              <div className="row" style={{ gap: 12 }}>
                <Field
                  label={t('contactName')}
                  required
                  htmlFor={`ec-name-${idx}`}
                  error={errors.emergencyContacts?.[idx]?.name?.message}
                >
                  <Input
                    id={`ec-name-${idx}`}
                    {...register(`emergencyContacts.${idx}.name`)}
                    error={!!errors.emergencyContacts?.[idx]?.name}
                  />
                </Field>
                <Field
                  label={t('contactRelationship')}
                  required
                  htmlFor={`ec-rel-${idx}`}
                  error={errors.emergencyContacts?.[idx]?.relation?.message}
                >
                  <Input
                    id={`ec-rel-${idx}`}
                    {...register(`emergencyContacts.${idx}.relation`)}
                    error={!!errors.emergencyContacts?.[idx]?.relation}
                  />
                </Field>
              </div>
              <Field
                label={t('contactPhone')}
                required
                htmlFor={`ec-phone-${idx}`}
                error={errors.emergencyContacts?.[idx]?.phone?.message}
              >
                <Input
                  id={`ec-phone-${idx}`}
                  type="tel"
                  icon="phone"
                  {...register(`emergencyContacts.${idx}.phone`)}
                  error={!!errors.emergencyContacts?.[idx]?.phone}
                />
              </Field>
            </div>
          </div>
        ))}

        {fields.length < 2 && (
          <button
            type="button"
            onClick={() => append({ name: '', relation: '', phone: '', email: '' })}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              border: '1px dashed var(--border)',
              background: 'transparent',
              borderRadius: 'var(--r-md)',
              padding: '12px 16px',
              cursor: 'pointer',
              color: 'var(--primary)',
              fontSize: 14,
              fontWeight: 500,
              width: '100%',
              justifyContent: 'center',
            }}
          >
            + {t('addContact')}
          </button>
        )}
      </div>

      <div className="row" style={{ gap: 12, marginTop: 28 }}>
        <Button type="button" variant="secondary" icon="arrowLeft" onClick={onBack}>
          {t('back')}
        </Button>
        <Button type="submit" block loading={loading}>
          {t('complete')}
        </Button>
      </div>

      <div style={{ textAlign: 'center', marginTop: 14 }}>
        <button
          type="button"
          onClick={onSkip}
          disabled={loading}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--fg-tertiary)',
            fontSize: 13,
            cursor: 'pointer',
            textDecoration: 'underline',
          }}
        >
          {t('skip')}
        </button>
      </div>
    </form>
  );
}

// ── Wizard container ──────────────────────────────────────────────────────────

type WizardData = {
  step1?: Step1Values;
  step2?: Step2Values;
};

export default function OnboardingPage() {
  const t = useTranslations('portal.onboarding');
  const router = useRouter();
  const { user } = usePortalUser();

  const [step, setStep] = useState(0);
  const [data, setData] = useState<WizardData>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const STEP_TITLES = [t('step1Title'), t('step2Title'), t('step3Title')];

  const submit = async (emergencyContacts: EmergencyContactValues[]) => {
    if (!data.step1 || !data.step2) return;
    setLoading(true);
    setServerError(null);
    try {
      await portalApi.post('/api/portal/onboarding/complete', {
        // Step 1 fields
        occupation: data.step1.occupation || undefined,
        // Step 2 fields
        addressStreet: data.step2.addressStreet,
        addressCity: data.step2.addressCity || undefined,
        addressState: data.step2.addressState || undefined,
        addressPostalCode: data.step2.addressPostalCode || undefined,
        addressCountryCt: data.step2.addressCountryCt || undefined,
        // Step 3
        emergencyContacts,
      } satisfies Partial<OnboardingCompleteInput>);
      router.push('/portal');
    } catch {
      setServerError('Something went wrong. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--bg-canvas)',
      }}
    >
      <Card
        style={{
          width: 'min(540px, 100%)',
          padding: 40,
        }}
      >
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'var(--primary)',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 800,
              fontSize: 17,
              color: '#fff',
            }}
            aria-hidden
          >
            G
          </div>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--fg-primary)' }}>
            Gallium
          </span>
        </div>

        {/* Heading */}
        <h1
          style={{
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: '-0.015em',
            color: 'var(--fg-primary)',
            marginBottom: 4,
          }}
        >
          {t('title')}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--fg-secondary)', marginBottom: 24 }}>
          {STEP_TITLES[step]}
        </p>

        {/* Step dots */}
        <StepDots current={step} total={3} />

        {/* Server error */}
        {serverError && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--r-md)',
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              fontSize: 14,
              marginBottom: 16,
            }}
          >
            {serverError}
          </div>
        )}

        {/* Step 1 */}
        {step === 0 && (
          <Step1
            t={t}
            onNext={(values) => {
              setData((d) => ({ ...d, step1: values }));
              setStep(1);
            }}
            initialValues={{
              firstName: data.step1?.firstName ?? user?.firstName ?? '',
              lastName: data.step1?.lastName ?? user?.lastName ?? '',
              phone: data.step1?.phone ?? user?.phone ?? '',
              occupation: data.step1?.occupation ?? user?.occupation ?? '',
            }}
          />
        )}

        {/* Step 2 */}
        {step === 1 && (
          <Step2
            t={t}
            onNext={(values) => {
              setData((d) => ({ ...d, step2: values }));
              setStep(2);
            }}
            onBack={() => setStep(0)}
            initialValues={data.step2}
          />
        )}

        {/* Step 3 */}
        {step === 2 && (
          <Step3
            t={t}
            onComplete={(values) => submit(values.emergencyContacts)}
            onBack={() => setStep(1)}
            onSkip={() => submit([])}
            loading={loading}
          />
        )}
      </Card>
    </div>
  );
}
