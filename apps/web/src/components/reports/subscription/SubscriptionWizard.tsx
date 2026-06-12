'use client';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Tooltip } from 'primereact/tooltip';
import type { Datasource, ParameterDef } from '@ga10/shared';
import CronBuilder from './CronBuilder';
import { ParamsStep } from './ParamsStep';

interface TemplateOption {
  id: string;
  name: string;
}

interface TemplateDetail {
  id: string;
  name: string;
  datasources: Datasource[];
  parameters?: ParameterDef[];
}

const TIMEZONES = [
  { label: 'America/La_Paz (BOT âˆ’4)', value: 'America/La_Paz' },
  { label: 'America/New_York (ET)', value: 'America/New_York' },
  { label: 'America/Chicago (CT)', value: 'America/Chicago' },
  { label: 'America/Denver (MT)', value: 'America/Denver' },
  { label: 'America/Los_Angeles (PT)', value: 'America/Los_Angeles' },
  { label: 'Europe/London (GMT)', value: 'Europe/London' },
  { label: 'Europe/Madrid (CET)', value: 'Europe/Madrid' },
  { label: 'UTC', value: 'UTC' },
];

const DELIVERY_CHANNELS = [
  { label: 'Email', value: 'email' },
  { label: 'Webhook', value: 'webhook' },
];

const NAME_MAX = 50;

async function fetchTemplates(): Promise<TemplateOption[]> {
  const res = await fetch('/api/reports/templates');
  if (!res.ok) return [];
  return res.json() as Promise<TemplateOption[]>;
}

async function fetchTemplateDetail(id: string): Promise<TemplateDetail | null> {
  const res = await fetch(`/api/reports/templates/${id}`);
  if (!res.ok) return null;
  return res.json() as Promise<TemplateDetail>;
}

async function createSubscription(body: unknown) {
  const csrf = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('ga10_csrf='))
    ?.split('=')[1];

  const res = await fetch('/api/reports/subscriptions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Failed to create subscription');
  return res.json() as Promise<{ id: string }>;
}

// â”€â”€â”€ Wizard â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function SubscriptionWizard() {
  const t = useTranslations('reports.subscriptions.wizard');
  const router = useRouter();
  const [step, setStep] = useState(0);

  // Step 0 â€” Template
  const [templateId, setTemplateId] = useState('');

  // Step 1 â€” flat param values (single datasource per report).
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [paramsValid, setParamsValid] = useState(false);

  const setParamValue = useCallback((name: string, value: string) => {
    setParamValues((prev) => ({ ...prev, [name]: value }));
  }, []);

  // Step 2 â€” CRON
  const [cronExpr, setCronExpr] = useState('0 9 * * MON');
  const [timezone, setTimezone] = useState('America/La_Paz');

  // Step 3 â€” Delivery
  const [deliveryChannel, setDeliveryChannel] = useState('email');
  const [deliveryEmail, setDeliveryEmail] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');

  // Step 4 â€” Review
  const [name, setName] = useState('');

  const { data: templates = [], isLoading: templatesLoading } = useQuery({ queryKey: ['report-templates-list'], queryFn: fetchTemplates });

  const { data: templateDetail, isLoading: detailLoading } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: !!templateId,
  });

  const datasources = templateDetail?.datasources?.filter((ds) =>
    ds.type === 'internal' || ds.type === 'prisma-query' || ds.type === 'rest-api' || ds.type === 'static'
  ) ?? [];

  // Params are declared at the report level (the inputs the report requires).
  // One datasource per report, so all param values live in its single slice.
  const declaredParams: ParameterDef[] = templateDetail?.parameters ?? [];
  const datasource = datasources[0];

  const createMutation = useMutation({
    mutationFn: createSubscription,
    onSuccess: () => {
      router.push('/reports/subscriptions');
    },
  });

  const handleCreate = useCallback(() => {
    createMutation.mutate({
      name: name.trim(),
      templateId,
      cronExpr,
      timezone,
      params: datasource ? { [datasource.id]: paramValues } : {},
      delivery: {
        channel: deliveryChannel,
        email: deliveryEmail || undefined,
        webhookUrl: webhookUrl || undefined,
      },
    });
  }, [name, templateId, cronExpr, timezone, paramValues, datasource, deliveryChannel, deliveryEmail, webhookUrl, createMutation]);

  const stepItems = [
    { label: t('step1') },
    { label: t('step2') },
    { label: t('step3') },
    { label: t('step4') },
    { label: t('step5') },
  ];

  const canAdvance = () => {
    if (step === 0) return !!templateId;
    if (step === 1) return paramsValid;
    if (step === 3) return !!deliveryEmail || !!webhookUrl;
    return true;
  };

  return (
    <div className="space-y-8">
      <Tooltip target="[data-pr-tooltip]" style={{ maxWidth: 320, fontSize: 12 }} />
      {/* Custom Steps UI */}
      <div className="flex items-center w-full relative pt-2 pb-4">
        {stepItems.map((item, index) => {
          const isCurrent = index === step;
          const isCompleted = index < step;
          return (
            <div key={item.label} className="flex-1 flex flex-col items-center relative group">
              {index < stepItems.length - 1 && (
                <div className="absolute left-[50%] top-4 w-full h-[2px] bg-[var(--color-muted-bg)] z-0" />
              )}
              {index < stepItems.length - 1 && (
                <div
                  className={`absolute left-[50%] top-4 w-full h-[2px] z-0 transition-colors duration-500 ease-in-out ${
                    isCompleted ? 'bg-[var(--color-primary,#2563eb)]' : 'bg-transparent'
                  }`}
                />
              )}
              <div
                className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 ease-in-out ${
                  isCurrent
                    ? 'bg-[var(--color-primary,#2563eb)] text-[var(--color-primary-fg,#ffffff)] shadow-[0_0_0_4px_rgba(37,99,235,0.15)] scale-110'
                    : isCompleted
                      ? 'bg-[var(--color-primary,#2563eb)] text-[var(--color-primary-fg,#ffffff)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-faint)] border-2 border-[var(--color-border)]'
                }`}
              >
                {isCompleted ? <span className="pi pi-check text-xs font-bold" /> : (index + 1)}
              </div>
              <span className={`mt-3 text-sm font-bold text-center transition-colors duration-300 ${
                isCurrent ? 'text-[var(--color-primary,#2563eb)]' :
                isCompleted ? 'text-[var(--color-fg)] font-medium text-xs' :
                'text-[var(--color-faint)] font-medium text-xs'
              }`}>
                {item.label}
              </span>
            </div>
          );
        })}
      </div>

      {step === 0 && (
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium">{t('selectTemplateLabel')}</label>
          <Dropdown
            value={templateId}
            onChange={(e) => {
              // Reset param state when switching templates so the step-1 gate
              // can't carry a previous template's validity.
              setTemplateId(e.value as string);
              setParamValues({});
              setParamsValid(false);
            }}
            options={templates.map((tpl) => ({ label: tpl.name, value: tpl.id }))}
            placeholder={t('selectTemplatePlaceholder')}
            loading={templatesLoading}
            emptyMessage={t('loading')}
            className="w-full"
          />
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t('paramsLabel')}</p>
          {detailLoading ? (
            <p className="text-sm text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
          ) : (
            <ParamsStep
              datasource={datasource}
              params={declaredParams}
              values={paramValues}
              onChange={setParamValue}
              onValidChange={setParamsValid}
            />
          )}
        </div>
      )}

      {step === 2 && (
        <div className="pt-2">
          <CronBuilder value={cronExpr} onChange={setCronExpr} timezone={timezone} onTimezoneChange={setTimezone} />
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('deliveryChannelLabel')}</label>
            <Dropdown
              value={deliveryChannel}
              onChange={(e) => setDeliveryChannel(e.value as string)}
              options={DELIVERY_CHANNELS}
              className="w-full"
            />
          </div>
          {deliveryChannel === 'email' && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('emailLabel')}</label>
              <InputText
                value={deliveryEmail}
                onChange={(e) => setDeliveryEmail(e.target.value)}
                placeholder="recipient@example.com"
                className="w-full"
              />
            </div>
          )}
          {deliveryChannel === 'webhook' && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('webhookLabel')}</label>
              <InputText
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-server.com/hook"
                className="w-full"
              />
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('nameLabel')} <span className="text-[var(--color-danger)]">*</span></label>
            <InputText
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
              placeholder={t('namePlaceholder')}
              className="w-full"
              maxLength={NAME_MAX}
            />
            <span className="text-xs text-[var(--color-faint)] self-end">{name.length}/{NAME_MAX}</span>
          </div>
          <div className="rounded-lg border border-[var(--color-border)] p-4 text-sm space-y-1">
            <p><span className="font-medium">{t('summaryTemplate')}:</span> {templates.find((tpl) => tpl.id === templateId)?.name ?? templateId}</p>
            <p><span className="font-medium">{t('summaryCron')}:</span> <span className="font-mono">{cronExpr}</span> ({timezone})</p>
            <p><span className="font-medium">{t('summaryDelivery')}:</span> {deliveryChannel}</p>
          </div>
          {createMutation.isError && (
            <p className="text-sm text-[var(--color-danger)]">
              {createMutation.error instanceof Error ? createMutation.error.message : t('createError')}
            </p>
          )}
        </div>
      )}

      <div className="flex justify-between">
        <Button
          label={t('back')}
          severity="secondary"
          outlined
          onClick={() => setStep((s) => s - 1)}
          disabled={step === 0}
        />
        {step < 4 ? (
          <Button
            label={t('next')}
            icon="pi pi-arrow-right"
            iconPos="right"
            onClick={() => setStep((s) => s + 1)}
            disabled={!canAdvance()}
          />
        ) : (
          <Button
            label={createMutation.isPending ? t('creating') : t('create')}
            icon="pi pi-check"
            loading={createMutation.isPending}
            onClick={handleCreate}
            disabled={!name.trim() || createMutation.isPending}
          />
        )}
      </div>
    </div>
  );
}
