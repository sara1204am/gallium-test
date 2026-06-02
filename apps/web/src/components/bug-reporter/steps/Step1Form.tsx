'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';
import { Message } from 'primereact/message';
import {
  bugReportFormSchema,
  type BugReportFormValues,
  DEFAULT_BUG_REPORT_FORM,
} from '../schemas/bug-report-form.schema';

const DESCRIPTION_TIP_MIN_WORDS = 30;
const DESCRIPTION_TIP_DEBOUNCE_MS = 1500;
const TITLE_MAX = 120;
const DESCRIPTION_MAX = 5000;
const STEPS_MAX = 5000;

interface Step1FormProps {
  defaultValues?: Partial<BugReportFormValues>;
  onValidSubmit: (values: BugReportFormValues) => void;
  onChange?: (values: BugReportFormValues, isValid: boolean) => void;
  registerSubmit?: (submit: () => void) => void;
}

export function Step1Form({ defaultValues, onValidSubmit, onChange, registerSubmit }: Step1FormProps) {
  const t = useTranslations('bugReporter');
  const initial = useMemo<BugReportFormValues>(
    () => ({ ...DEFAULT_BUG_REPORT_FORM, ...defaultValues }),
    [defaultValues],
  );
  const { control, handleSubmit, watch, trigger, getValues, formState } = useForm<
    z.input<typeof bugReportFormSchema>,
    unknown,
    BugReportFormValues
  >({
    resolver: zodResolver(bugReportFormSchema),
    defaultValues: initial,
    mode: 'onChange',
  });

  const description = watch('description') ?? '';
  const wordCount = useMemo(() => description.trim().split(/\s+/).filter(Boolean).length, [description]);
  const [showDescriptionTip, setShowDescriptionTip] = useState(false);

  // WHY: the resolver/schema input type makes `steps` optional (it has a default),
  // but parent callbacks expect the resolved output shape where `steps` is a string.
  // Normalize the optional field so the form's raw values match BugReportFormValues.
  const toOutput = (
    values: z.input<typeof bugReportFormSchema>,
  ): BugReportFormValues => ({ ...values, steps: values.steps ?? '' });

  // WHY: watch() returns a fresh object each render; using it as a useEffect dep
  // creates an infinite loop with parent setState. Subscribe via watch(cb) instead.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // WHY: watch(cb) closes over formState.isValid at subscription time, so the
  // transition false→true caused by the same change never propagates. Pair it
  // with an explicit effect that pushes current values whenever isValid flips.
  useEffect(() => {
    const subscription = watch((value) => {
      onChangeRef.current?.(value as BugReportFormValues, formState.isValid);
    });
    return () => subscription.unsubscribe();
  }, [watch, formState.isValid]);

  useEffect(() => {
    onChangeRef.current?.(toOutput(getValues()), formState.isValid);
  }, [formState.isValid, getValues]);

  // WHY: watch(cb) does not fire on mount; when remounted with draft/prefill
  // values, the parent never receives the initial validity. Trigger validation
  // and push the initial snapshot up.
  useEffect(() => {
    void trigger().then((isValid) => {
      onChangeRef.current?.(toOutput(getValues()), isValid);
    });
  }, [trigger, getValues]);

  useEffect(() => {
    if (wordCount === 0) {
      setShowDescriptionTip(false);
      return;
    }
    if (wordCount >= DESCRIPTION_TIP_MIN_WORDS) {
      setShowDescriptionTip(false);
      return;
    }
    const handle = setTimeout(() => setShowDescriptionTip(true), DESCRIPTION_TIP_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [wordCount]);

  useEffect(() => {
    registerSubmit?.(() => handleSubmit(onValidSubmit)());
  }, [registerSubmit, handleSubmit, onValidSubmit]);

  const severityOptions = useMemo(
    () => [
      { label: t('severity.low'), value: 'low' as const },
      { label: t('severity.medium'), value: 'medium' as const },
      { label: t('severity.high'), value: 'high' as const },
    ],
    [t],
  );

  return (
    <form
      onSubmit={handleSubmit(onValidSubmit)}
      className="flex flex-col gap-4"
      noValidate
      aria-label={t('panelTitle')}
    >
      <Controller
        name="title"
        control={control}
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-1">
            <label htmlFor="bug-title" className="text-sm font-medium">
              {t('titleLabel')}
            </label>
            <InputText
              id="bug-title"
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              maxLength={TITLE_MAX}
              placeholder={t('titlePlaceholder')}
              aria-invalid={fieldState.invalid}
            />
            <span className="text-xs text-color-secondary self-end">
              {t('titleMax', { current: field.value.length, max: TITLE_MAX })}
            </span>
            {fieldState.error && fieldState.isTouched && (
              <Message severity="error" text={t('titleRequiredError')} />
            )}
          </div>
        )}
      />

      <Controller
        name="description"
        control={control}
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-1">
            <label htmlFor="bug-description" className="text-sm font-medium">
              {t('descriptionLabel')}
            </label>
            <InputTextarea
              id="bug-description"
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              rows={5}
              autoResize
              maxLength={DESCRIPTION_MAX}
              placeholder={t('descriptionPlaceholder')}
              aria-invalid={fieldState.invalid}
            />
            {fieldState.error && fieldState.isTouched && (
              <Message severity="error" text={t('descriptionMinError')} />
            )}
            {showDescriptionTip && !(fieldState.error && fieldState.isTouched) && (
              <Message severity="info" text={t('step1.descriptionTip')} />
            )}
          </div>
        )}
      />

      <Controller
        name="steps"
        control={control}
        render={({ field }) => (
          <div className="flex flex-col gap-1">
            <label htmlFor="bug-steps" className="text-sm font-medium">
              {t('stepsLabel')}
            </label>
            <InputTextarea
              id="bug-steps"
              value={field.value ?? ''}
              onChange={(e) => field.onChange(e.target.value)}
              rows={4}
              autoResize
              maxLength={STEPS_MAX}
              placeholder={t('stepsPlaceholder')}
            />
          </div>
        )}
      />

      <Controller
        name="severity"
        control={control}
        render={({ field }) => (
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('severityLabel')}</label>
            <SelectButton
              value={field.value}
              onChange={(e) => e.value && field.onChange(e.value)}
              options={severityOptions}
              allowEmpty={false}
              aria-label={t('severityLabel')}
            />
          </div>
        )}
      />
    </form>
  );
}
