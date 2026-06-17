'use client';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef } from '@ga10/shared';
import { recipientBindingParam } from './recipient-binding';
import { RecipientStep, type RecipientSelection } from './RecipientStep';
import { BroadcastParamsStep } from './BroadcastParamsStep';

interface TemplateOption { id: string; name: string }
interface TemplateDetail { id: string; name: string; datasources: Datasource[]; parameters?: ParameterDef[] }

const DELIVERY_CHANNELS = [
  { label: 'Email', value: 'email' },
  { label: 'Webhook', value: 'webhook' },
  { label: 'Email + Webhook', value: 'both' },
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

async function createBroadcast(body: unknown) {
  const csrf = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1];
  const res = await fetch('/api/reports/broadcasting', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Failed to create broadcasting');
  return res.json() as Promise<{ id: string }>;
}

function selectionCount(s: RecipientSelection | null): number {
  if (!s) return 0;
  return s.mode === 'filter' ? s.count : s.recipients.length;
}

function selectionSampleId(s: RecipientSelection | null, bindingName?: string): string | undefined {
  if (!s) return undefined;
  if (s.mode === 'filter') return s.sampleId;
  const first = s.recipients[0];
  if (!first) return undefined;
  return bindingName ? String(first.extraParams?.[bindingName] ?? first.externalId) : first.externalId;
}

export default function BroadcastingWizard() {
  const t = useTranslations('reports.broadcasting.wizard');
  const router = useRouter();

  const [step, setStep] = useState(0);
  const [templateId, setTemplateId] = useState('');
  const [selection, setSelection] = useState<RecipientSelection | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [paramsValid, setParamsValid] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState('email');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [subject, setSubject] = useState('');
  const [name, setName] = useState('');

  const setParamValue = useCallback((n: string, v: string) => setParamValues((p) => ({ ...p, [n]: v })), []);

  const { data: templates = [], isLoading: templatesLoading } = useQuery({ queryKey: ['report-templates-list'], queryFn: fetchTemplates });
  const { data: templateDetail, isLoading: detailLoading } = useQuery({
    queryKey: ['report-template-detail', templateId],
    queryFn: () => fetchTemplateDetail(templateId),
    enabled: !!templateId,
  });

  const datasources = templateDetail?.datasources?.filter((ds) =>
    ds.type === 'internal' || ds.type === 'prisma-query' || ds.type === 'rest-api' || ds.type === 'static') ?? [];
  const datasource = datasources[0];
  const declaredParams: ParameterDef[] = templateDetail?.parameters ?? [];
  const bindingParam = recipientBindingParam(declaredParams);

  const count = selectionCount(selection);
  const withEmail = selection?.mode === 'explicit' ? selection.recipients.filter((r) => r.email).length : count;

  const createMutation = useMutation({
    mutationFn: createBroadcast,
    onSuccess: (data) => router.push(`/reports/broadcasting/${data.id}`),
  });

  const handleCreate = useCallback(() => {
    if (!selection) return;
    const base = {
      name: name.trim() || `Broadcasting ${new Date().toLocaleDateString()}`,
      templateId,
      params: datasource ? { [datasource.id]: paramValues } : {},
      delivery: { channel: deliveryChannel, webhookUrl: webhookUrl || undefined, subject: subject || undefined },
    };
    const payload = selection.mode === 'filter'
      ? { ...base, recipientSource: { source: selection.source, filters: selection.filters, bindingParam: selection.bindingParam } }
      : { ...base, recipients: selection.recipients };
    createMutation.mutate(payload);
  }, [selection, name, templateId, datasource, paramValues, deliveryChannel, webhookUrl, subject, createMutation]);

  const stepItems = [
    { label: t('reportStep') },
    { label: t('recipientsStep') },
    { label: t('paramsStep') },
    { label: t('deliveryStep') },
    { label: t('confirmStep') },
  ];

  const deliveryValid = deliveryChannel === 'email' || !!webhookUrl;

  const canAdvance = () => {
    if (step === 0) return !!templateId;
    if (step === 1) return !!selection;
    if (step === 2) return paramsValid;
    if (step === 3) return deliveryValid;
    return true;
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center w-full relative pt-2 pb-4">
        {stepItems.map((item, index) => {
          const isCurrent = index === step;
          const isCompleted = index < step;
          return (
            <div key={item.label} className="flex-1 flex flex-col items-center relative group">
              {index < stepItems.length - 1 && <div className="absolute left-[50%] top-4 w-full h-[2px] bg-[var(--color-muted-bg)] z-0" />}
              {index < stepItems.length - 1 && (
                <div className={`absolute left-[50%] top-4 w-full h-[2px] z-0 transition-colors duration-500 ease-in-out ${isCompleted ? 'bg-[var(--color-primary,#2563eb)]' : 'bg-transparent'}`} />
              )}
              <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 ease-in-out ${
                isCurrent ? 'bg-[var(--color-primary,#2563eb)] text-[var(--color-primary-fg,#ffffff)] shadow-[0_0_0_4px_rgba(37,99,235,0.15)] scale-110'
                  : isCompleted ? 'bg-[var(--color-primary,#2563eb)] text-[var(--color-primary-fg,#ffffff)]'
                    : 'bg-[var(--color-surface)] text-[var(--color-faint)] border-2 border-[var(--color-border)]'}`}>
                {isCompleted ? <span className="pi pi-check text-xs font-bold" /> : (index + 1)}
              </div>
              <span className={`mt-3 text-sm font-bold text-center transition-colors duration-300 ${isCurrent ? 'text-[var(--color-primary,#2563eb)]' : isCompleted ? 'text-[var(--color-fg)] font-medium text-xs' : 'text-[var(--color-faint)] font-medium text-xs'}`}>{item.label}</span>
            </div>
          );
        })}
      </div>

      {/* Step 0 â€” Reporte */}
      {step === 0 && (
        <div className="space-y-3">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('templateLabel')}</label>
            <Dropdown
              value={templateId}
              onChange={(e) => { setTemplateId(e.value as string); setSelection(null); setParamValues({}); setParamsValid(false); }}
              options={templates.map((tpl) => ({ label: tpl.name, value: tpl.id }))}
              placeholder={t('selectTemplate')}
              loading={templatesLoading}
              emptyMessage={t('loading')}
              className="w-full"
            />
          </div>
          {bindingParam && (
            <p className="text-xs text-[var(--color-muted)]">{t('onePerLabel', { entity: bindingParam.label ?? bindingParam.name })}</p>
          )}
        </div>
      )}

      {/* Step 1 â€” Destinatarios */}
      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t('recipientsLabel')}</p>
          {detailLoading ? (
            <p className="text-sm text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
          ) : (
            <RecipientStep bindingParam={bindingParam} onChange={setSelection} />
          )}
          {count > 0 && <p className="text-xs text-[var(--color-muted)]">{t('selectionSummary', { count })}</p>}
        </div>
      )}

      {/* Step 2 â€” ParÃ¡metros + Prueba */}
      {step === 2 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t('paramsLabel')}</p>
          {detailLoading ? (
            <p className="text-sm text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
          ) : (
            <BroadcastParamsStep
              datasource={datasource}
              params={declaredParams}
              bindingParamName={bindingParam?.name}
              sampleId={selectionSampleId(selection, bindingParam?.name)}
              values={paramValues}
              onChange={setParamValue}
              onValidChange={setParamsValid}
            />
          )}
        </div>
      )}

      {/* Step 3 â€” Entrega */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('deliveryLabel')}</label>
            <Dropdown value={deliveryChannel} onChange={(e) => setDeliveryChannel(e.value as string)} options={DELIVERY_CHANNELS} className="w-full" />
          </div>
          {(deliveryChannel === 'email' || deliveryChannel === 'both') && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('emailSubject')}</label>
              <InputText value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t('emailSubjectPlaceholder')} className="w-full" />
              {count > 0 && withEmail < count && <p className="text-xs text-[var(--color-warning)]">{t('coverageWarning', { withEmail, count })}</p>}
            </div>
          )}
          {(deliveryChannel === 'webhook' || deliveryChannel === 'both') && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('webhookUrl')}</label>
              <InputText value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://your-server.com/webhook" className="w-full" />
            </div>
          )}
        </div>
      )}

      {/* Step 4 â€” Confirmar */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('nameLabel')}</label>
            <InputText value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder2')} className="w-full" />
          </div>
          <div className="rounded-lg border border-[var(--color-border)] p-4 text-sm space-y-1">
            <p><span className="font-medium">{t('summaryTemplate')}:</span> {templates.find((tpl) => tpl.id === templateId)?.name ?? templateId}</p>
            <p><span className="font-medium">{t('summaryRecipients')}:</span> {count}</p>
            <p><span className="font-medium">{t('summaryDelivery')}:</span> {deliveryChannel}{(deliveryChannel === 'email' || deliveryChannel === 'both') ? ` â†’ ${withEmail}/${count}` : ''}</p>
          </div>
          {createMutation.isError && (
            <p className="text-sm text-[var(--color-danger)]">{createMutation.error instanceof Error ? createMutation.error.message : t('createError')}</p>
          )}
        </div>
      )}

      <div className="flex justify-between">
        <Button label={t('back')} severity="secondary" outlined onClick={() => setStep((s) => s - 1)} disabled={step === 0} />
        {step < 4 ? (
          <Button label={t('next')} icon="pi pi-arrow-right" iconPos="right" onClick={() => setStep((s) => s + 1)} disabled={!canAdvance()} />
        ) : (
          <Button label={createMutation.isPending ? t('creating') : t('create')} icon="pi pi-check" loading={createMutation.isPending} onClick={handleCreate} disabled={!selection} />
        )}
      </div>
    </div>
  );
}
