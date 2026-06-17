// `<OfficeForm>` — chrome-agnostic office add/edit form body.
//
// Owns RHF + Zod + the TanStack Query mutation + validation. Renders ONLY a
// 3-tab body (Identity / Location / Contact) + a submit row — no page header,
// no dialog header. Hosted by both the `@modal/(.)offices/…` interceptor and
// the full-page fallbacks.
'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import {
  createOffice,
  updateOffice,
  moveOffice,
  getOffice,
  getOfficeStats,
  listOffices,
  fillOfficeGps,
  standardizeOfficeAddress,
  type OfficeType,
  type OperatingHours,
  type OfficeCreateInput,
  type OfficeUpdateInput,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/context/ToastContext';
import { IconPicker } from '@/components/offices/IconPicker';
import { HoursEditor } from '@/components/offices/HoursEditor';
import { OFFICE_TYPE_OPTIONS } from '@/components/offices/office-types';

// ─── Schema ───────────────────────────────────────────────────────────────────

const CODE_RE = /^[a-zA-Z0-9_-]+$/;

const OFFICE_TYPE_VALUES = OFFICE_TYPE_OPTIONS.map((o) => o.value) as [OfficeType, ...OfficeType[]];

// Must mirror the server (`operatingHoursSchema`, schemas/office.ts): a row needs
// a non-empty `days` and HH:MM times. Otherwise an incomplete row passes the client
// but the server rejects the whole payload with a generic `invalid` (no field marked).
const TIME_RE = /^\d{2}:\d{2}$/;

const hoursSchema = z.object({
  days: z.string().trim().min(1).max(50),
  openTime: z.string().regex(TIME_RE),
  closeTime: z.string().regex(TIME_RE),
});

const officeSchema = z.object({
  code: z.string().trim().min(1).max(50).regex(CODE_RE),
  name: z.string().max(100),
  parentId: z.string().max(50),
  // '' = "— Select type"; otherwise one of the enum values.
  typeId: z.union([z.literal(''), z.enum(OFFICE_TYPE_VALUES)]),
  icon: z.string().max(50),
  status: z.enum(['active', 'inactive']),
  countryCt: z.string().max(50),
  regionCt: z.string().max(50),
  cityCt: z.string().max(50),
  gpsCoordinates: z.string().max(50),
  address: z.string().max(2000),
  addressStreet: z.string().max(200),
  addressPostalCode: z.string().max(20),
  addressCity: z.string().max(100),
  addressCountry: z.string().max(100),
  phone: z.string().max(100),
  hours: z.array(hoursSchema),
  notes: z.string().max(10000),
});

type OfficeFields = z.infer<typeof officeSchema>;

function emptyFields(defaultParentId = ''): OfficeFields {
  return {
    code: '',
    name: '',
    parentId: defaultParentId,
    typeId: '',
    icon: '',
    status: 'active',
    countryCt: '',
    regionCt: '',
    cityCt: '',
    gpsCoordinates: '',
    address: '',
    addressStreet: '',
    addressPostalCode: '',
    addressCity: '',
    addressCountry: '',
    phone: '',
    hours: [],
    notes: '',
  };
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface OfficeFormProps {
  /** `create` opens a blank form; `edit` loads the record by `id`. */
  mode: 'create' | 'edit';
  /** Required when `mode === 'edit'`. */
  id?: string;
  /** Optional parent-office prefill for "add child" (create mode only). */
  defaultParentId?: string;
  /** Called after a successful create/update. */
  onDone: () => void;
  /** Expose RHF `formState.isDirty` so the modal can wire the dirty-guard. */
  onDirtyChange?: (dirty: boolean) => void;
}

type TabKey = 'identity' | 'location' | 'contact';

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Office create/edit form body — 3 tabs (Identity / Location / Contact) with
 * IconPicker, HoursEditor and AI-assisted GPS + address-standardization buttons.
 */
export function OfficeForm({ mode, id, defaultParentId = '', onDone, onDirtyChange }: OfficeFormProps) {
  const t = useTranslations('offices.form');
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    control,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<OfficeFields>({
    resolver: zodResolver(officeSchema),
    defaultValues: emptyFields(defaultParentId),
  });

  const [activeTab, setActiveTab] = useState<TabKey>('identity');
  // Reveal the AI-extracted structured-address section after Standardize.
  const [showStructured, setShowStructured] = useState(false);
  // Which AI badge is currently shown ('' | 'gps' | 'addr'). Visible for 3s.
  const [aiBadge, setAiBadge] = useState<'' | 'gps' | 'addr'>('');

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Parent dropdown options: all active, non-deleted offices (both modes —
  // edit can reparent too; self is filtered out, the server cycle-check rejects
  // descendants).
  const parentsQuery = useQuery({
    // limit is capped at 200 by officeListQuerySchema (the lazy-loading
    // threshold); 500 returns a 400 "invalid". 200 covers the flat parent picker.
    queryKey: ['offices', 'list', 'for-parent'],
    queryFn: () => listOffices({ limit: 200 }),
  });
  const parentOptions = [
    { label: t('parentNone'), value: '' },
    ...(parentsQuery.data?.rows ?? [])
      .filter((o) => !o.softDelete && o.id !== id)
      .map((o) => ({
        value: o.id,
        label: `${o.icon ? `${o.icon} ` : ''}${o.name || o.code} (${o.code})`,
      })),
  ];

  const typeOptions = [{ label: t('typeNone'), value: '' }, ...OFFICE_TYPE_OPTIONS];

  // Edit mode: load relation counts so we can BLOCK disabling an office that
  // still has active users / beneficiaries / sub-offices (preventive — the
  // server enforces the same rule). Counts also feed the breakdown note below.
  const statsQuery = useQuery({
    queryKey: ['office-stats', id],
    queryFn: () => getOfficeStats(id as string),
    enabled: mode === 'edit' && Boolean(id),
  });
  const stats = statsQuery.data;
  const disableBlocked =
    mode === 'edit' && !!stats && (stats.userCount > 0 || stats.beneficiaryCount > 0 || stats.childCount > 0);

  const statusOptions = [
    { label: t('status.active'), value: 'active' as const },
    {
      label: t('status.inactive'),
      value: 'inactive' as const,
      disabled: disableBlocked && watch('status') === 'active',
    },
  ];

  // Edit mode: load the record and seed the form.
  const detailQuery = useQuery({
    queryKey: ['office', id],
    queryFn: () => getOffice(id as string),
    enabled: mode === 'edit' && Boolean(id),
  });

  useEffect(() => {
    const row = detailQuery.data;
    if (!row) return;
    reset({
      code: row.code,
      name: row.name ?? '',
      parentId: row.officeDependencyId ?? '',
      typeId: row.typeId ?? '',
      icon: row.icon ?? '',
      status: row.status === false ? 'inactive' : 'active',
      countryCt: row.countryCt ?? '',
      regionCt: row.regionCt ?? '',
      cityCt: row.cityCt ?? '',
      gpsCoordinates: row.gpsCoordinates ?? '',
      address: row.address ?? '',
      addressStreet: row.addressStreet ?? '',
      addressPostalCode: row.addressPostalCode ?? '',
      addressCity: row.addressCity ?? '',
      addressCountry: row.addressCountry ?? '',
      phone: row.phone ?? '',
      hours: row.hours ?? [],
      notes: row.notes ?? '',
    });
    if (row.addressStreet || row.addressCity || row.addressPostalCode || row.addressCountry) {
      setShowStructured(true);
    }
  }, [detailQuery.data, reset]);

  // ─── Save mutation ────────────────────────────────────────────────────────

  const mutation = useMutation({
    mutationFn: async (data: OfficeFields) => {
      const common = {
        name: data.name || undefined,
        typeId: data.typeId || undefined,
        icon: data.icon || undefined,
        countryCt: data.countryCt || undefined,
        regionCt: data.regionCt || undefined,
        cityCt: data.cityCt || undefined,
        gpsCoordinates: data.gpsCoordinates || undefined,
        address: data.address || undefined,
        addressStreet: data.addressStreet || undefined,
        addressPostalCode: data.addressPostalCode || undefined,
        addressCity: data.addressCity || undefined,
        addressCountry: data.addressCountry || undefined,
        phone: data.phone || undefined,
        hours: data.hours.length > 0 ? data.hours : undefined,
        notes: data.notes || undefined,
      };
      if (mode === 'create') {
        const payload: OfficeCreateInput = {
          code: data.code,
          parentId: data.parentId || undefined,
          ...common,
        };
        return createOffice(payload);
      }
      const payload: OfficeUpdateInput = {
        code: data.code,
        status: data.status === 'active',
        ...common,
      };
      const updated = await updateOffice(id as string, payload);
      // Reparent via the move endpoint (it owns the parent-exists + cycle check)
      // when the parent changed. The server is authoritative; the client only
      // filters self out of the options.
      const originalParent = detailQuery.data?.officeDependencyId ?? '';
      if ((data.parentId || '') !== originalParent) {
        await moveOffice(id as string, data.parentId || null);
      }
      return updated;
    },
    onSuccess: () => {
      // Refresh the tree + this office's detail so the saved changes show
      // everywhere (not stale cache), give clear feedback, then let the shell
      // navigate away.
      queryClient.invalidateQueries({ queryKey: ['office-tree'] });
      if (mode === 'edit' && id) {
        queryClient.invalidateQueries({ queryKey: ['office', id] });
      }
      toast.success(t(mode === 'create' ? 'toasts.created' : 'toasts.saved'));
      onDone();
    },
  });

  function onSubmit(data: OfficeFields) {
    mutation.mutate(data);
  }

  // On invalid submit, jump to the tab holding the error (code lives on Identity).
  function onInvalid() {
    if (errors.code) setActiveTab('identity');
  }

  // ─── AI: Fill GPS ─────────────────────────────────────────────────────────

  // NOTE: server enforces ai/write perms — buttons are always shown; a 403 from
  // the API surfaces as an error toast.
  const gpsMutation = useMutation({
    mutationFn: () =>
      fillOfficeGps({
        address: watch('address') || undefined,
        cityCt: watch('cityCt') || undefined,
        countryCt: watch('countryCt') || undefined,
        regionCt: watch('regionCt') || undefined,
      }),
    onSuccess: (res) => {
      setValue('gpsCoordinates', res.gpsCoordinates, { shouldDirty: true });
      flashBadge('gps');
      toast.success(t('toasts.gpsFilled'));
    },
    onError: () => toast.error(t('toasts.aiError')),
  });

  function handleFillGps() {
    if (!watch('address') && !watch('cityCt') && !watch('countryCt')) {
      toast.warn(t('toasts.gpsMissing'));
      return;
    }
    gpsMutation.mutate();
  }

  // ─── AI: Standardize address ──────────────────────────────────────────────

  const stdMutation = useMutation({
    mutationFn: () => standardizeOfficeAddress({ address: watch('address') }),
    onSuccess: (res) => {
      setValue('addressStreet', res.addressStreet ?? '', { shouldDirty: true });
      setValue('addressPostalCode', res.addressPostalCode ?? '', { shouldDirty: true });
      setValue('addressCity', res.addressCity ?? '', { shouldDirty: true });
      setValue('addressCountry', res.addressCountry ?? '', { shouldDirty: true });
      setShowStructured(true);
      flashBadge('addr');
      toast.success(t('toasts.addressStandardized'));
    },
    onError: () => toast.error(t('toasts.aiError')),
  });

  function handleStandardize() {
    if (!watch('address')) {
      toast.warn(t('toasts.addressEmpty'));
      return;
    }
    stdMutation.mutate();
  }

  function flashBadge(which: 'gps' | 'addr') {
    setAiBadge(which);
    setTimeout(() => setAiBadge(''), 3000);
  }

  const saving = mutation.isPending;
  const apiError = mutation.isError ? formatError(mutation.error, t) : null;

  // ─── Tab error dots ───────────────────────────────────────────────────────
  // A tab shows a red dot when any field it owns has a validation error.
  const tabErrors: Record<TabKey, boolean> = {
    identity: Boolean(errors.code || errors.name || errors.parentId || errors.typeId || errors.icon || errors.status),
    location: Boolean(
      errors.countryCt ||
        errors.regionCt ||
        errors.cityCt ||
        errors.gpsCoordinates ||
        errors.address ||
        errors.addressStreet ||
        errors.addressPostalCode ||
        errors.addressCity ||
        errors.addressCountry,
    ),
    contact: Boolean(errors.phone || errors.hours || errors.notes),
  };

  const tabs: { key: TabKey; label: string; icon: string }[] = [
    { key: 'identity', label: t('tabs.identity'), icon: 'pi-info-circle' },
    { key: 'location', label: t('tabs.location'), icon: 'pi-map-marker' },
    { key: 'contact', label: t('tabs.contact'), icon: 'pi-users' },
  ];

  if (mode === 'edit' && detailQuery.isLoading) {
    return <p style={S.muted}>{t('actions.saving')}</p>;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} style={S.form} noValidate>
      {/* Tab strip */}
      <div style={S.tabStrip} role="tablist">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              style={{ ...S.tab, ...(active ? S.tabActive : {}) }}
            >
              <i className={`pi ${tab.icon}`} style={{ fontSize: 14 }} />
              {tab.label}
              {tabErrors[tab.key] && <span style={S.tabErrorDot} />}
            </button>
          );
        })}
      </div>

      {/* ── Tab: Identity ── */}
      <div style={{ ...S.tabPanel, display: activeTab === 'identity' ? 'flex' : 'none' }} role="tabpanel">
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.code')} *</span>
            <input
              {...register('code', {
                onChange: (e) => {
                  e.target.value = e.target.value.toUpperCase();
                },
              })}
              readOnly={mode === 'edit'}
              aria-readonly={mode === 'edit'}
              style={{
                ...S.input,
                fontFamily: 'monospace',
                ...(mode === 'edit' ? S.inputReadOnly : {}),
                ...(errors.code ? S.inputError : {}),
              }}
              maxLength={50}
              placeholder={t('fields.codePlaceholder')}
            />
            <span style={S.hint}>{t('fields.codeHint')}</span>
            {errors.code && <span style={S.errMsg}>{t('errors.code')}</span>}
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.name')}</span>
            <input {...register('name')} style={S.input} maxLength={100} placeholder={t('fields.namePlaceholder')} />
          </label>
        </div>

        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.parentId')}</span>
            <Controller
              name="parentId"
              control={control}
              render={({ field }) => (
                <Dropdown
                  inputId="office-parent"
                  value={field.value}
                  options={parentOptions}
                  optionLabel="label"
                  optionValue="value"
                  onChange={(e) => field.onChange(e.value)}
                  placeholder={t('parentNone')}
                  filter
                  filterPlaceholder={t('parentSearch')}
                  style={{ width: '100%' }}
                />
              )}
            />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.typeId')}</span>
            <Controller
              name="typeId"
              control={control}
              render={({ field }) => (
                <Dropdown
                  inputId="office-type"
                  value={field.value}
                  options={typeOptions}
                  optionLabel="label"
                  optionValue="value"
                  onChange={(e) => field.onChange(e.value ?? '')}
                  placeholder={t('typeNone')}
                  style={{ width: '100%' }}
                />
              )}
            />
          </label>
        </div>

        {mode === 'edit' && (
          <label style={S.field}>
            <span style={S.label}>{t('fields.status')}</span>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Dropdown
                  inputId="office-status"
                  value={field.value}
                  options={statusOptions}
                  optionLabel="label"
                  optionValue="value"
                  optionDisabled="disabled"
                  onChange={(e) => field.onChange(e.value)}
                  style={{ width: '100%' }}
                />
              )}
            />
            {disableBlocked && stats && (
              <div style={S.disableNote}>
                <div style={S.disableNoteTitle}>
                  <i className="pi pi-lock" style={{ fontSize: 12 }} />
                  {t('disableBlocked.title')}
                </div>
                <ul style={S.disableNoteList}>
                  {stats.userCount > 0 && <li>{t('disableBlocked.users', { count: stats.userCount })}</li>}
                  {stats.beneficiaryCount > 0 && (
                    <li>{t('disableBlocked.beneficiaries', { count: stats.beneficiaryCount })}</li>
                  )}
                  {stats.childCount > 0 && <li>{t('disableBlocked.children', { count: stats.childCount })}</li>}
                </ul>
                <div style={S.disableNoteHint}>{t('disableBlocked.hint')}</div>
              </div>
            )}
          </label>
        )}

        <label style={S.field}>
          <span style={S.label}>{t('fields.icon')}</span>
          <Controller
            name="icon"
            control={control}
            render={({ field }) => (
              <IconPicker value={field.value} onChange={(v) => field.onChange(v ?? '')} />
            )}
          />
          <span style={S.hint}>{t('fields.iconHint')}</span>
        </label>
      </div>

      {/* ── Tab: Location ── */}
      <div style={{ ...S.tabPanel, display: activeTab === 'location' ? 'flex' : 'none' }} role="tabpanel">
        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.country')}</span>
            <input {...register('countryCt')} style={S.input} maxLength={50} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.region')}</span>
            <input {...register('regionCt')} style={S.input} maxLength={50} />
          </label>
        </div>

        <div style={S.row}>
          <label style={S.field}>
            <span style={S.label}>{t('fields.city')}</span>
            <input {...register('cityCt')} style={S.input} maxLength={50} />
          </label>
          <label style={S.field}>
            <span style={S.label}>{t('fields.gps')}</span>
            <div style={S.gpsGroup}>
              <input
                {...register('gpsCoordinates')}
                style={{ ...S.input, fontFamily: 'monospace', fontSize: 12, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                maxLength={50}
                placeholder={t('fields.gpsPlaceholder')}
              />
              <button
                type="button"
                onClick={handleFillGps}
                disabled={gpsMutation.isPending}
                style={{ ...S.aiBtnSolid, ...(gpsMutation.isPending ? S.btnDisabled : {}) }}
              >
                <i className="pi pi-sparkles" style={{ fontSize: 12 }} />
                {gpsMutation.isPending ? t('ai.loading') : t('ai.fillGps')}
              </button>
              {aiBadge === 'gps' && <span style={S.aiBadge}>{t('ai.aiBadge')}</span>}
            </div>
          </label>
        </div>

        <label style={S.field}>
          <span style={S.label}>{t('fields.address')}</span>
          <Controller
            name="address"
            control={control}
            render={({ field }) => (
              <InputTextarea
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                autoResize
                rows={3}
                maxLength={2000}
                placeholder={t('fields.addressPlaceholder')}
                style={{ width: '100%' }}
              />
            )}
          />
          <div style={S.stdRow}>
            <button
              type="button"
              onClick={handleStandardize}
              disabled={stdMutation.isPending}
              style={{ ...S.aiBtnOutline, ...(stdMutation.isPending ? S.btnDisabled : {}) }}
            >
              <i className="pi pi-sparkles" style={{ fontSize: 12 }} />
              {stdMutation.isPending ? t('ai.standardizing') : t('ai.standardize')}
            </button>
            <span style={S.hint}>{t('ai.standardizeHint')}</span>
            {aiBadge === 'addr' && <span style={S.aiBadge}>{t('ai.aiBadge')}</span>}
          </div>
        </label>

        {showStructured && (
          <div style={S.structuredBox}>
            <div style={S.structuredTitle}>{t('ai.structuredAddress')}</div>
            <div style={S.row}>
              <label style={S.field}>
                <span style={S.label}>{t('fields.addressStreet')}</span>
                <input {...register('addressStreet')} style={S.input} maxLength={200} />
              </label>
              <label style={S.field}>
                <span style={S.label}>{t('fields.addressPostalCode')}</span>
                <input {...register('addressPostalCode')} style={S.input} maxLength={20} />
              </label>
              <label style={S.field}>
                <span style={S.label}>{t('fields.addressCity')}</span>
                <input {...register('addressCity')} style={S.input} maxLength={100} />
              </label>
              <label style={S.field}>
                <span style={S.label}>{t('fields.addressCountry')}</span>
                <input {...register('addressCountry')} style={S.input} maxLength={100} />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* ── Tab: Contact ── */}
      <div style={{ ...S.tabPanel, display: activeTab === 'contact' ? 'flex' : 'none' }} role="tabpanel">
        <label style={S.field}>
          <span style={S.label}>{t('fields.phone')}</span>
          <input {...register('phone')} style={S.input} maxLength={100} placeholder={t('fields.phonePlaceholder')} />
        </label>

        <label style={S.field}>
          <span style={S.label}>{t('fields.hours')}</span>
          <Controller
            name="hours"
            control={control}
            render={({ field }) => (
              <HoursEditor value={field.value as OperatingHours[]} onChange={field.onChange} />
            )}
          />
          {errors.hours && <span style={S.errMsg}>{t('errors.hours')}</span>}
        </label>

        <label style={S.field}>
          <span style={S.label}>{t('fields.notes')}</span>
          <Controller
            name="notes"
            control={control}
            render={({ field }) => (
              <InputTextarea
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                autoResize
                rows={4}
                maxLength={10000}
                placeholder={t('fields.notesPlaceholder')}
                style={{ width: '100%' }}
              />
            )}
          />
        </label>
      </div>

      {apiError && <div style={S.apiError}>{apiError}</div>}

      <div style={S.actions}>
        <button type="submit" style={S.primary} disabled={saving}>
          {mode === 'create'
            ? saving
              ? t('actions.creating')
              : t('actions.create')
            : saving
              ? t('actions.saving')
              : t('actions.save')}
        </button>
      </div>
    </form>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatError(e: unknown, t: (k: string) => string): string {
  if (e instanceof ApiError) {
    if (e.code === 'code_taken') return t('errors.codeTaken');
    if (e.code === 'parent_not_found') return t('errors.parentNotFound');
    if (e.code === 'cycle_detected') return t('errors.cycleDetected');
    if (e.code === 'office_has_dependents') return t('errors.officeHasDependents');
    if (e.status === 403) return t('errors.forbidden');
    if (e.code === 'invalid') return t('errors.invalid');
  }
  return t('errors.generic');
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  tabStrip: { display: 'flex', gap: 4, borderBottom: '1px solid var(--color-border, #e5e7eb)' },
  tab: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '10px 14px',
    background: 'none',
    border: 'none',
    borderBottom: '2px solid transparent',
    marginBottom: -1,
    fontSize: 14,
    fontWeight: 500,
    color: '#94a3b8',
    cursor: 'pointer',
  },
  tabActive: { color: '#3b82f6', borderBottomColor: '#3b82f6' },
  tabErrorDot: { width: 6, height: 6, borderRadius: '50%', background: '#ef4444', display: 'inline-block' },
  tabPanel: { flexDirection: 'column', gap: 16, paddingTop: 6 },
  row: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 13, color: 'var(--color-muted)' },
  hint: { fontSize: 12, color: '#94a3b8' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  inputError: { borderColor: 'var(--color-danger, #dc2626)' },
  inputReadOnly: { background: '#f1f5f9', color: '#64748b', cursor: 'not-allowed' },
  disableNote: { marginTop: 6, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 'var(--radius)', padding: '8px 10px' },
  disableNoteTitle: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#b45309' },
  disableNoteList: { margin: '4px 0', paddingLeft: 22, fontSize: 12, color: '#92400e' },
  disableNoteHint: { fontSize: 11, color: '#a16207' },
  errMsg: { fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  gpsGroup: { display: 'flex', alignItems: 'center', gap: 6 },
  aiBtnSolid: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    background: '#8b5cf6',
    color: 'white',
    border: '1px solid #7c3aed',
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderRadius: 'var(--radius)',
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
    marginLeft: -1,
    whiteSpace: 'nowrap',
  },
  aiBtnOutline: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    background: 'white',
    color: '#8b5cf6',
    border: '1px solid #ddd6fe',
    borderRadius: 'var(--radius)',
    padding: '7px 12px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnDisabled: { opacity: 0.6, cursor: 'not-allowed' },
  aiBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    background: '#818cf8',
    color: 'white',
    fontSize: 10,
    fontWeight: 700,
    padding: '3px 7px',
    borderRadius: 20,
    animation: 'fadeIn .3s ease',
    whiteSpace: 'nowrap',
  },
  stdRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 },
  structuredBox: { borderLeft: '2px solid #818cf8', paddingLeft: 12, animation: 'fadeIn .3s ease', display: 'flex', flexDirection: 'column', gap: 8 },
  structuredTitle: { fontSize: 12, color: '#818cf8', fontWeight: 700 },
  apiError: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
};
