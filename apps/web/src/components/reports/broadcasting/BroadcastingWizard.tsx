'use client';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { TabView, TabPanel } from 'primereact/tabview';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef } from '@ga10/shared';
import RecipientImport, { type RecipientRow } from './RecipientImport';

interface TemplateOption {
  id: string;
  name: string;
  slug: string;
}

interface TemplateDetail {
  id: string;
  name: string;
  datasources: Datasource[];
}

interface ManualRecipient {
  externalId: string;
  name: string;
  email: string;
}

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
  const csrf = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('zn45_csrf='))
    ?.split('=')[1];

  const res = await fetch('/api/reports/broadcasting', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Failed to create broadcasting');
  return res.json() as Promise<{ id: string }>;
}

// ─── Per-datasource param section ─────────────────────────────────────────────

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
            placeholder="valor"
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

export default function BroadcastingWizard() {
  const t = useTranslations('reports.broadcasting.wizard');
  const router = useRouter();

  const [step, setStep] = useState(0);
  const [templateId, setTemplateId] = useState('');
  // Per-datasource params: Record<dsId, Record<paramName, value>>
  const [params, setParams] = useState<Record<string, Record<string, string>>>({});
  const [deliveryChannel, setDeliveryChannel] = useState('email');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [subject, setSubject] = useState('');
  const [recipients, setRecipients] = useState<RecipientRow[]>([]);
  const [manualRow, setManualRow] = useState<ManualRecipient>({ externalId: '', name: '', email: '' });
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
    mutationFn: createBroadcast,
    onSuccess: (data) => {
      router.push(`/reports/broadcasting/${data.id}`);
    },
  });

  const addManualRecipient = useCallback(() => {
    if (!manualRow.externalId.trim() || !manualRow.name.trim()) return;
    setRecipients((prev) => [...prev, {
      externalId: manualRow.externalId.trim(),
      name: manualRow.name.trim(),
      email: manualRow.email.trim() || undefined,
    }]);
    setManualRow({ externalId: '', name: '', email: '' });
  }, [manualRow]);

  const handleCreate = useCallback(() => {
    createMutation.mutate({
      name: name.trim() || `Broadcasting ${new Date().toLocaleDateString()}`,
      templateId,
      params,
      delivery: {
        channel: deliveryChannel,
        webhookUrl: webhookUrl || undefined,
        subject: subject || undefined,
      },
      recipients,
    });
  }, [name, templateId, params, deliveryChannel, webhookUrl, subject, recipients, createMutation]);

  const stepItems = [
    { label: t('step1') },
    { label: t('step2') },
    { label: t('step3') },
    { label: t('step4') },
  ];

  const canAdvance = () => {
    if (step === 0) return !!templateId;
    if (step === 2) return recipients.length > 0;
    return true;
  };

  return (
    <div className="space-y-8">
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

      {/* Step 0 — Template + Delivery */}
      {step === 0 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('templateLabel')}</label>
            <Dropdown
              value={templateId}
              onChange={(e) => setTemplateId(e.value as string)}
              options={templates.map((t) => ({ label: t.name, value: t.id }))}
              placeholder={t('selectTemplate')}
              className="w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('deliveryLabel')}</label>
            <Dropdown
              value={deliveryChannel}
              onChange={(e) => setDeliveryChannel(e.value as string)}
              options={DELIVERY_CHANNELS}
              className="w-full"
            />
          </div>

          {(deliveryChannel === 'webhook' || deliveryChannel === 'both') && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('webhookUrl')}</label>
              <InputText
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-server.com/webhook"
                className="w-full"
              />
            </div>
          )}

          {(deliveryChannel === 'email' || deliveryChannel === 'both') && (
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">{t('emailSubject')}</label>
              <InputText
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t('emailSubjectPlaceholder')}
                className="w-full"
              />
            </div>
          )}
        </div>
      )}

      {/* Step 1 — Per-datasource Params */}
      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t('paramsLabel')}</p>
          {datasources.length > 0 ? (
            datasources.map((ds) => (
              <DsParamSection
                key={ds.id}
                ds={ds}
                values={params[ds.id] ?? {}}
                onChange={(dsId, vals) => setParams((p) => ({ ...p, [dsId]: vals }))}
              />
            ))
          ) : (
            <p className="text-sm text-gray-400">{t('noParams')}</p>
          )}
        </div>
      )}

      {/* Step 2 — Recipients */}
      {step === 2 && (
        <div className="space-y-4">
          <TabView>
            <TabPanel header={t('manualTab')}>
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <InputText
                    value={manualRow.externalId}
                    onChange={(e) => setManualRow((r) => ({ ...r, externalId: e.target.value }))}
                    placeholder="ID"
                  />
                  <InputText
                    value={manualRow.name}
                    onChange={(e) => setManualRow((r) => ({ ...r, name: e.target.value }))}
                    placeholder={t('namePlaceholder')}
                  />
                  <InputText
                    value={manualRow.email}
                    onChange={(e) => setManualRow((r) => ({ ...r, email: e.target.value }))}
                    placeholder="Email"
                  />
                </div>
                <Button
                  label={t('addRecipient')}
                  icon="pi pi-plus"
                  size="small"
                  outlined
                  onClick={addManualRecipient}
                  disabled={!manualRow.externalId.trim() || !manualRow.name.trim()}
                />
                {recipients.length > 0 && (
                  <p className="text-xs text-gray-500">
                    {t('recipientCount', { count: recipients.length })}
                  </p>
                )}
              </div>
            </TabPanel>
            <TabPanel header={t('csvTab')}>
              <div className="mt-4">
                <RecipientImport onImport={setRecipients} />
                {recipients.length > 0 && (
                  <p className="mt-2 text-xs text-gray-500">
                    {t('recipientCount', { count: recipients.length })}
                  </p>
                )}
              </div>
            </TabPanel>
          </TabView>
        </div>
      )}

      {/* Step 3 — Confirm */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium">{t('nameLabel')}</label>
            <InputText
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('namePlaceholder2')}
              className="w-full"
            />
          </div>

          <div className="rounded-lg border border-gray-200 p-4 text-sm">
            <p><span className="font-medium">{t('summaryTemplate')}:</span> {templates.find((t) => t.id === templateId)?.name ?? templateId}</p>
            <p><span className="font-medium">{t('summaryRecipients')}:</span> {recipients.length}</p>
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
        {step < 3 ? (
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
            disabled={recipients.length === 0}
          />
        )}
      </div>
    </div>
  );
}
