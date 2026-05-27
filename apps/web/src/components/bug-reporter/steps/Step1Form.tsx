'use client';

import { useEffect, useRef, useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';
import { Message } from 'primereact/message';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { step1FormSchema, type Step1FormData } from '../schemas/bug-report-form.schema';
import { useBugReporterStore } from '@/store/bug-reporter.store';

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 5000;
const STEPS_MAX = 5000;
const TIP_MIN_WORDS = 30;

export default function Step1Form() {
  const t = useTranslations('bugReporter');
  const formData = useBugReporterStore((s) => s.formData);
  const setFormData = useBugReporterStore((s) => s.setFormData);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const [showQualityTip, setShowQualityTip] = useState(false);
  const tipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    register,
    watch,
    formState: { errors },
    setValue,
  } = useForm<Step1FormData>({
    resolver: zodResolver(step1FormSchema),
    defaultValues: {
      title: formData.title || '',
      description: formData.description || '',
      steps: formData.steps || '',
      severity: (formData.severity as 'low' | 'medium' | 'high') || undefined,
    },
  });

  const { ref: titleRegisterRef, ...titleRest } = register('title');
  const watchedValues = watch();

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setFormData({
        title: watchedValues.title || '',
        description: watchedValues.description || '',
        steps: watchedValues.steps || '',
        severity: watchedValues.severity || '',
      });
    }, 300);
    return () => clearTimeout(timeout);
  }, [watchedValues, setFormData]);

  const descriptionValue = watch('description', '');

  useEffect(() => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    tipTimerRef.current = setTimeout(() => {
      const words = (descriptionValue || '').trim().split(/\s+/).filter(Boolean).length;
      setShowQualityTip(words > 0 && words < TIP_MIN_WORDS);
    }, 1500);
    return () => {
      if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    };
  }, [descriptionValue]);

  const severityOptions = [
    { label: t('severityLow'), value: 'low' },
    { label: t('severityMedium'), value: 'medium' },
    { label: t('severityHigh'), value: 'high' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="br-title" className="text-sm font-medium">
          {t('titleLabel')}
        </label>
        <InputText
          id="br-title"
          ref={(el) => {
            titleRegisterRef(el);
            titleRef.current = el;
          }}
          maxLength={TITLE_MAX}
          className="w-full"
          {...titleRest}
        />
        <div className="flex items-center justify-between">
          {errors.title && (
            <Message severity="error" text={errors.title.message || ''} className="text-xs" />
          )}
          <span className="text-xs text-muted ml-auto">
            {t('titleCounter', { current: watchedValues.title?.length || 0, max: TITLE_MAX })}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="br-description" className="text-sm font-medium">
          {t('descriptionLabel')}
        </label>
        <InputTextarea
          id="br-description"
          rows={5}
          maxLength={DESCRIPTION_MAX}
          className="w-full"
          {...register('description')}
        />
        <div className="flex flex-col gap-1">
          {errors.description && (
            <Message severity="error" text={errors.description.message || ''} className="text-xs" />
          )}
          {showQualityTip && !errors.description && (
            <Message severity="info" text={t('descriptionQualityTip')} className="text-xs" />
          )}
          <span className="text-xs text-muted ml-auto">
            {t('descriptionCounter', { current: watchedValues.description?.length || 0, max: DESCRIPTION_MAX })}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="br-steps" className="text-sm font-medium">
          {t('stepsLabel')}
        </label>
        <InputTextarea
          id="br-steps"
          rows={4}
          maxLength={STEPS_MAX}
          className="w-full"
          {...register('steps')}
        />
        {errors.steps && (
          <Message severity="error" text={errors.steps.message || ''} className="text-xs" />
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium">{t('severityLabel')}</label>
        <SelectButton
          options={severityOptions}
          value={watchedValues.severity}
          onChange={(e) => setValue('severity', e.value, { shouldValidate: true, shouldDirty: true })}
          className="w-full"
        />
        {errors.severity && (
          <Message severity="error" text={errors.severity.message || ''} className="text-xs" />
        )}
      </div>
    </div>
  );
}
