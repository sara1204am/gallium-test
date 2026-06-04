'use client';

// AlertForm — create / edit, with template picker (create only), validation,
// live Type/Priority preview, RecipientPicker, schedule and a dirty guard.
// Ported from the prototype's alert-form.jsx (.g-* markup). On create it POSTs
// the alert and, when "send" is chosen and there is no schedule, also POSTs
// /send. On edit it PATCHes.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  type AlertRecipientInput,
  type AlertTemplateRow,
  createAlert,
  editAlert,
  listAlertTemplates,
  sendAlert,
} from '@/lib/api/alert';
import { useToast } from '@/context/ToastContext';
import { RecipientPicker } from './RecipientPicker';
import { PriorityPill, TypeTag, fmtDateTime, toLocalInput } from './primitives';
import { Icon } from './Icon';

export type AlertFormMode = 'create' | 'edit';

export interface AlertFormInitialData {
  id?: string;
  title: string;
  content: string;
  type: number;
  priority: number;
  scheduledAt?: string | null;
  sent?: boolean;
  recipients: AlertRecipientInput[];
}

export interface AlertFormProps {
  mode?: AlertFormMode;
  alertId?: string;
  initialData?: AlertFormInitialData;
  /** Called after a successful save. */
  onDone: () => void;
  /** Called when the Cancel button is pressed (defaults to onDone). The host can
   *  route this through a dirty-guard before actually closing the modal. */
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface FormState {
  title: string;
  content: string;
  type: number;
  priority: number;
  scheduledAt: string;
  recipients: AlertRecipientInput[];
}

const EMPTY_FORM: FormState = { title: '', content: '', type: 1, priority: 1, scheduledAt: '', recipients: [] };

type FormErrors = Partial<Record<'title' | 'content' | 'recipients', string>>;

export function AlertForm({ mode = 'create', alertId, initialData, onDone, onCancel, onDirtyChange }: AlertFormProps) {
  const t = useTranslations('adminPages.alerts');
  const toast = useToast();
  const queryClient = useQueryClient();

  const base: FormState = useMemo(
    () =>
      initialData
        ? {
            title: initialData.title || '',
            content: initialData.content || '',
            type: initialData.type || 1,
            priority: initialData.priority || 1,
            scheduledAt: initialData.scheduledAt ? toLocalInput(initialData.scheduledAt) : '',
            recipients: initialData.recipients || [],
          }
        : EMPTY_FORM,
    [initialData],
  );

  const [form, setForm] = useState<FormState>(base);
  const [errors, setErrors] = useState<FormErrors>({});
  const [templateId, setTemplateId] = useState('');
  const initialRef = useRef(JSON.stringify(base));

  const isDirty = JSON.stringify(form) !== initialRef.current;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  }

  // Templates (create mode only).
  const { data: templates } = useQuery<AlertTemplateRow[]>({
    queryKey: ['alert-templates'],
    queryFn: listAlertTemplates,
    enabled: mode === 'create',
    staleTime: 5 * 60 * 1000,
  });

  function applyTemplate(id: string) {
    setTemplateId(id);
    const tpl = templates?.find((x) => x.id === id);
    if (!tpl) return;
    setForm((f) => ({ ...f, title: tpl.title, content: tpl.content, type: tpl.type, priority: tpl.priority }));
    setErrors({});
    toast.info(t('toast.templateApplied'), t('toast.templateAppliedDetail', { name: tpl.name }));
  }

  function validate(): boolean {
    const e: FormErrors = {};
    if (!form.title.trim()) e.title = t('validation.titleRequired');
    else if (form.title.length > 100) e.title = t('validation.titleMax');
    if (!form.content.trim()) e.content = t('validation.contentRequired');
    else if (form.content.length > 10000) e.content = t('validation.contentMax');
    if (!form.recipients.length) e.recipients = t('validation.recipientsRequired');
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const mutation = useMutation<void, Error, boolean>({
    mutationFn: async (sendNow: boolean) => {
      const payload = {
        title: form.title.trim(),
        content: form.content.trim(),
        type: Number(form.type),
        priority: Number(form.priority),
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
        recipients: form.recipients,
      };
      if (mode === 'edit' && (alertId || initialData?.id)) {
        const id = (alertId ?? initialData?.id) as string;
        await editAlert(id, payload);
        if (sendNow && !payload.scheduledAt) {
          await sendAlert(id);
        }
        return;
      }
      const created = await createAlert(payload);
      if (sendNow && !payload.scheduledAt) {
        await sendAlert(created.id);
      }
    },
    onSuccess: (_data, sendNow) => {
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      const id = alertId ?? initialData?.id;
      if (id) void queryClient.invalidateQueries({ queryKey: ['alert', id] });
      initialRef.current = JSON.stringify(form);
      if (mode === 'edit' && sendNow && !form.scheduledAt) {
        toast.success(t('toast.sent'));
      } else if (mode === 'edit') {
        toast.success(t('toast.updated'));
      } else if (sendNow && !form.scheduledAt) {
        toast.success(t('toast.createdAndSent'));
      } else if (form.scheduledAt) {
        toast.success(t('toast.scheduled'), t('toast.scheduledDetail', { date: fmtDateTime(new Date(form.scheduledAt).toISOString()) }));
      } else {
        toast.success(t('toast.draftSaved'), t('toast.draftSavedDetail'));
      }
      onDone();
    },
    onError: (err) => {
      const detail = err instanceof ApiError ? `${err.status} ${err.code}` : String(err);
      toast.error(mode === 'edit' ? t('toast.updateFailed') : t('toast.createFailed'), detail);
    },
  });

  function submit(sendNow: boolean) {
    if (!validate()) {
      toast.error(t('validation.fixHighlighted'));
      return;
    }
    mutation.mutate(sendNow);
  }

  const saving = mutation.isPending;
  const titleLen = form.title.length;
  const contentLen = form.content.length;
  const canSend = mode === 'create' || !initialData?.sent;
  const scheduled = !!form.scheduledAt;

  return (
    <div className="g-col" style={{ gap: 18 }}>
      {/* Template picker — only when creating */}
      {mode === 'create' && (
        <div
          className="g-card"
          style={{
            background: 'var(--g-surface-2)',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: 'var(--g-text-2)' }}>
            <Icon name="template" size={16} />
            {t('form.startFromTemplate')}
          </span>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div className="g-select-wrap" style={{ display: 'flex' }}>
              <select
                className="g-select"
                style={{ width: '100%' }}
                value={templateId}
                onChange={(e) => applyTemplate(e.target.value)}
                aria-label={t('form.template')}
              >
                <option value="">{t('form.blankAlert')}</option>
                {(templates ?? []).map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
              <span className="chev">
                <Icon name="chevronDown" size={15} />
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Title */}
      <div>
        <label className="g-label">
          {t('form.titleField')} <span style={{ color: 'var(--g-danger)' }}>*</span>
        </label>
        <input
          className={`g-input${errors.title ? ' invalid' : ''}`}
          value={form.title}
          maxLength={100}
          placeholder={t('form.titlePlaceholder')}
          onChange={(e) => set('title', e.target.value)}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          {errors.title ? (
            <div className="g-error-text">
              <Icon name="alertTriangle" size={13} />
              {errors.title}
            </div>
          ) : (
            <span />
          )}
          <span className="g-help" style={{ color: titleLen > 100 ? 'var(--g-danger)' : 'var(--g-subtle)' }}>
            {titleLen}/100
          </span>
        </div>
      </div>

      {/* Message */}
      <div>
        <label className="g-label">
          {t('form.messageField')} <span style={{ color: 'var(--g-danger)' }}>*</span>
        </label>
        <textarea
          className={`g-input${errors.content ? ' invalid' : ''}`}
          value={form.content}
          maxLength={10000}
          placeholder={t('form.messagePlaceholder')}
          onChange={(e) => set('content', e.target.value)}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          {errors.content ? (
            <div className="g-error-text">
              <Icon name="alertTriangle" size={13} />
              {errors.content}
            </div>
          ) : (
            <span />
          )}
          <span className="g-help" style={{ color: 'var(--g-subtle)' }}>
            {contentLen.toLocaleString()}/10,000
          </span>
        </div>
      </div>

      {/* Type + Priority */}
      <div className="g-grid-2">
        <div>
          <label className="g-label">{t('form.typeField')}</label>
          <div className="g-select-wrap" style={{ display: 'flex' }}>
            <select
              className="g-select"
              style={{ width: '100%' }}
              value={form.type}
              onChange={(e) => set('type', Number(e.target.value))}
              aria-label={t('form.typeField')}
            >
              <option value={1}>{t('types.message')}</option>
              <option value={2}>{t('types.notification')}</option>
              <option value={3}>{t('types.warning')}</option>
              <option value={4}>{t('types.error')}</option>
            </select>
            <span className="chev">
              <Icon name="chevronDown" size={15} />
            </span>
          </div>
          <div style={{ marginTop: 8 }}>
            <TypeTag type={Number(form.type)} label={t(`types.${typeKey(form.type)}` as 'types.message')} />
          </div>
        </div>
        <div>
          <label className="g-label">{t('form.priorityField')}</label>
          <div className="g-select-wrap" style={{ display: 'flex' }}>
            <select
              className="g-select"
              style={{ width: '100%' }}
              value={form.priority}
              onChange={(e) => set('priority', Number(e.target.value))}
              aria-label={t('form.priorityField')}
            >
              <option value={1}>{t('priority.low')}</option>
              <option value={2}>{t('priority.medium')}</option>
              <option value={3}>{t('priority.high')}</option>
            </select>
            <span className="chev">
              <Icon name="chevronDown" size={15} />
            </span>
          </div>
          <div style={{ marginTop: 8 }}>
            <PriorityPill priority={Number(form.priority)} label={t(`priority.${priorityKey(form.priority)}` as 'priority.low')} />
          </div>
        </div>
      </div>

      {/* Recipients */}
      <div>
        <label className="g-label">
          {t('form.recipientsField')} <span style={{ color: 'var(--g-danger)' }}>*</span>
        </label>
        <RecipientPicker
          value={form.recipients}
          error={errors.recipients}
          onChange={(v) => set('recipients', v)}
        />
      </div>

      {/* Schedule */}
      <div>
        <label className="g-label">
          {t('form.scheduleField')} <span style={{ fontWeight: 500, color: 'var(--g-subtle)' }}>· {t('form.optional')}</span>
        </label>
        <div className="g-row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="g-field" style={{ flex: '0 1 260px' }}>
            <span className="g-input-icon">
              <Icon name="calendar" size={15} />
            </span>
            <input
              type="datetime-local"
              className="g-input"
              style={{ paddingLeft: 33 }}
              value={form.scheduledAt}
              onChange={(e) => set('scheduledAt', e.target.value)}
            />
          </div>
          {form.scheduledAt && (
            <button type="button" className="g-btn g-btn-text g-btn-sm" onClick={() => set('scheduledAt', '')}>
              <Icon name="x" size={14} />
              {t('form.clear')}
            </button>
          )}
        </div>
        <div className="g-help">
          {form.scheduledAt ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Icon name="clock" size={13} />
              {t('form.scheduleHelpSet', { date: fmtDateTime(new Date(form.scheduledAt).toISOString()) })}
            </span>
          ) : (
            t('form.scheduleHelpEmpty')
          )}
        </div>
      </div>

      {/* Footer actions */}
      <div className="g-row" style={{ paddingTop: 4 }}>
        <span style={{ marginRight: 'auto' }} />
        <button type="button" className="g-btn g-btn-secondary" onClick={onCancel ?? onDone} disabled={saving}>
          {t('form.cancel')}
        </button>
        <button type="button" className="g-btn g-btn-secondary" onClick={() => submit(false)} disabled={saving}>
          {saving && <span className="g-spinner" />}
          {mode === 'edit' ? t('form.saveChanges') : t('form.saveDraft')}
        </button>
        {canSend && (
          <button type="button" className="g-btn g-btn-primary" onClick={() => submit(true)} disabled={saving}>
            {scheduled ? t('form.schedule') : t('form.saveAndSend')}
          </button>
        )}
      </div>
    </div>
  );
}

function typeKey(type: number): 'message' | 'notification' | 'warning' | 'error' {
  return ({ 1: 'message', 2: 'notification', 3: 'warning', 4: 'error' } as const)[type as 1 | 2 | 3 | 4] ?? 'message';
}
function priorityKey(p: number): 'low' | 'medium' | 'high' {
  return ({ 1: 'low', 2: 'medium', 3: 'high' } as const)[p as 1 | 2 | 3] ?? 'low';
}
