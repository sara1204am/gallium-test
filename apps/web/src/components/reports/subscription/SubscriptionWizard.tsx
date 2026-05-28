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

interface TemplateOption {
  id: string;
  name: string;
}

interface TemplateDetail {
  id: string;
  name: string;
  datasources: Datasource[];
}

const TIMEZONES = [
  { label: 'America/La_Paz (BOT −4)', value: 'America/La_Paz' },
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
    .find((c) => c.startsWith('zn45_csrf='))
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

// ─── Per-datasource param section ────────────────────────────────────────────

function DsParamSection({
  ds,
  values,
  onChange,
}: {
  ds: Datasource;
  values: Record<string, string>;
  onChange: (dsId: string, params: Record<string, string>) => void;
}) {
  const [open, setOpen] = useState(true);
  const label = ds.name ?? ds.queryKey ?? ds.id;
  const paramDefs: ParameterDef[] = ds.params ?? [];

  return (
    <div className="border border-gray-200 rounded-md">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-gray-500 bg-gray-50 rounded-t-md hover:bg-gray-100 transition-colors"
      >
        <i className={`pi ${open ? 'pi-chevron-down' : 'pi-chevron-right'} text-[10px]`} />
        {label}
      </button>

      {open && (
        <div className="px-3 py-2 space-y-2">
          {paramDefs.length > 0 ? (
            paramDefs.map((p) => (
              <div key={p.name} className="flex flex-col gap-1">
                <label className="text-xs text-gray-500">
                  {p.label ?? p.name}
                  {p.required && <span className="text-red-500"> *</span>}
                </label>
                <InputText
                  value={values[p.name] ?? ''}
                  onChange={(e) => onChange(ds.id, { ...values, [p.name]: e.target.value })}
                  placeholder={p.default != null ? String(p.default) : ''}
                  className="w-full text-sm"
                />
              </div>
            ))
          ) : (
            // No declared params — free key/value pairs
            <FreeKvRows dsId={ds.id} values={values} onChange={onChange} />
          )}
        </div>
      )}
    </div>
  );
}

function FreeKvRows({
  dsId,
  values,
  onChange,
}: {
  dsId: string;
  values: Record<string, string>;
  onChange: (dsId: string, params: Record<string, string>) => void;
}) {
  const entries = Object.entries(values);

  function set(oldKey: string, newKey: string, val: string) {
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      if (k === oldKey) { if (newKey) next[newKey] = val; }
      else next[k] = v;
    }
    if (!oldKey && newKey) next[newKey] = val;
    onChange(dsId, next);
  }

  const rows = entries.length > 0 ? entries : [['', ''] as [string, string]];

  return (
    <div className="space-y-1">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex gap-2">
          <InputText
            value={k}
            onChange={(e) => set(k, e.target.value, v)}
            placeholder="clave"
            className="flex-1 text-sm"
          />
          <InputText
            value={v}
            onChange={(e) => set(k, k, e.target.value)}
            placeholder="valor o 'hoy'"
            className="flex-1 text-sm"
          />
          {k && (
            <Button
              icon="pi pi-times"
              severity="danger"
              text
              size="small"
              onClick={() => { const n = { ...values }; delete n[k]; onChange(dsId, n); }}
            />
          )}
        </div>
      ))}
      {entries.length > 0 && (
        <Button
          label="+ agregar"
          text
          size="small"
          className="text-xs"
          onClick={() => onChange(dsId, { ...values, '': '' })}
        />
      )}
    </div>
  );
}

// ─── Wizard ───────────────────────────────────────────────────────────────────

export default function SubscriptionWizard() {
  const t = useTranslations('reports.subscriptions.wizard');
  const router = useRouter();
  const [step, setStep] = useState(0);

  // Step 0 — Template
  const [templateId, setTemplateId] = useState('');

  // Step 1 — Per-datasource Params: Record<dsId, Record<paramName, value>>
  const [params, setParams] = useState<Record<string, Record<string, string>>>({});

  // Step 2 — CRON
  const [cronExpr, setCronExpr] = useState('0 9 * * MON');
  const [timezone, setTimezone] = useState('America/La_Paz');

  // Step 3 — Delivery
  const [deliveryChannel, setDeliveryChannel] = useState('email');
  const [deliveryEmail, setDeliveryEmail] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');

  // Step 4 — Review
  const [name, setName] = useState('');

  const { data: templates = [] } = useQuery({ queryKey: ['report-templates-list'], queryFn: fetchTemplates });

  const { data: templateDetail } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: !!templateId,
  });

  const datasources = templateDetail?.datasources?.filter((ds) =>
    ds.type === 'internal' || ds.type === 'prisma-query' || ds.type === 'rest-api'
  ) ?? [];

  const createMutation = useMutation({
    mutationFn: createSubscription,
    onSuccess: () => {
      router.push('/reports/subscriptions');
    },
  });

  const handleCreate = useCallback(() => {
    createMutation.mutate({
      name: name.trim() || `Subscription ${new Date().toLocaleDateString()}`,
      templateId,
      cronExpr,
      timezone,
      params,
      delivery: {
        channel: deliveryChannel,
        email: deliveryEmail || undefined,
        webhookUrl: webhookUrl || undefined,
      },
    });
  }, [name, templateId, cronExpr, timezone, params, deliveryChannel, deliveryEmail, webhookUrl, createMutation]);

  const stepItems = [
    { label: t('step1') },
    { label: t('step2') },
    { label: t('step3') },
    { label: t('step4') },
    { label: t('step5') },
  ];

  const canAdvance = () => {
    if (step === 0) return !!templateId;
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
            <div key={index} className="flex-1 flex flex-col items-center relative group">
              {index < stepItems.length - 1 && (
                <div className="absolute left-[50%] top-4 w-full h-[2px] bg-gray-200 z-0" />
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
                      : 'bg-white text-gray-400 border-2 border-gray-200'
                }`}
              >
                {isCompleted ? <span className="pi pi-check text-xs font-bold" /> : (index + 1)}
              </div>
              <span className={`mt-3 text-sm font-bold text-center transition-colors duration-300 ${
                isCurrent ? 'text-[var(--color-primary,#2563eb)]' :
                isCompleted ? 'text-gray-700 font-medium text-xs' :
                'text-gray-400 font-medium text-xs'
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
            onChange={(e) => setTemplateId(e.value as string)}
            options={templates.map((t) => ({ label: t.name, value: t.id }))}
            placeholder={t('selectTemplatePlaceholder')}
            className="w-full"
          />
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium">{t('paramsLabel')}</p>
            <i
              className="pi pi-info-circle text-gray-400 cursor-help text-xs"
              data-pr-tooltip="Dynamic date expressions:&#10;• hoy — today&#10;• ayer — yesterday&#10;• inicio_mes_actual — first day of month&#10;• fin_mes_actual — last day of month&#10;• inicio_mes_anterior / fin_mes_anterior"
              data-pr-position="right"
            />
          </div>

          {datasources.length > 0 ? (
            <div className="space-y-3">
              {datasources.map((ds) => (
                <DsParamSection
                  key={ds.id}
                  ds={ds}
                  values={params[ds.id] ?? {}}
                  onChange={(dsId, vals) => setParams((p) => ({ ...p, [dsId]: vals }))}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">{t('dynamicParamsHint')}</p>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <CronBuilder value={cronExpr} onChange={setCronExpr} />
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('timezoneLabel')}</label>
            <Dropdown
              value={timezone}
              onChange={(e) => setTimezone(e.value as string)}
              options={TIMEZONES}
              className="w-full"
            />
          </div>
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
            <label className="text-sm font-medium">{t('nameLabel')}</label>
            <InputText
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('namePlaceholder')}
              className="w-full"
            />
          </div>
          <div className="rounded-lg border border-gray-200 p-4 text-sm space-y-1">
            <p><span className="font-medium">{t('summaryTemplate')}:</span> {templates.find((t) => t.id === templateId)?.name ?? templateId}</p>
            <p><span className="font-medium">{t('summaryCron')}:</span> <span className="font-mono">{cronExpr}</span> ({timezone})</p>
            <p><span className="font-medium">{t('summaryDelivery')}:</span> {deliveryChannel}</p>
          </div>
          {createMutation.isError && (
            <p className="text-sm text-red-600">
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
          />
        )}
      </div>
    </div>
  );
}
