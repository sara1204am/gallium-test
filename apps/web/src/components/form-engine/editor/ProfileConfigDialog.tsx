'use client';

// Form Engine — Profile Config Dialog (create / edit).
//
// Opens as a centered PrimeReact Dialog. Allows creating or editing a
// form_profile_config record:
//   - scopeType (user | role | office)
//   - scopeId   (free text; identifies the actual user/role/office)
//   - priority  (number; higher wins when multiple configs apply)
//   - fieldOverrides — per-field table: visible, required, defaultValue
//
// POST /api/form-engine/workbench-forms/[formDefinitionId]/profile-configs
// PUT  /api/form-engine/workbench-forms/[formDefinitionId]/profile-configs/[config.id]

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Checkbox } from 'primereact/checkbox';
import { listAdminUsers, listRoles } from '@/lib/api/admin-user';
import { listOffices } from '@/lib/api/office';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ScopeType = 'user' | 'role' | 'office';

export interface FieldRef {
  key: string;
  label?: string;
  type: string;
}

export interface FieldOverride {
  visible?: boolean;
  required?: boolean;
  defaultValue?: string;
}

export interface ProfileConfig {
  id: string;
  scopeType: ScopeType;
  scopeId: string;
  priority: number;
  /** field key → override object */
  fieldOverrides: Record<string, FieldOverride>;
  sectionOverrides: Record<string, unknown>;
}

export interface ProfileConfigDialogProps {
  visible: boolean;
  onHide: () => void;
  formDefinitionId: string;
  /** When provided, the dialog is in edit mode. */
  config?: ProfileConfig;
  formFields: FieldRef[];
  onSaved: (config: ProfileConfig) => void;
}

// ─── Default priorities per scope ─────────────────────────────────────────────

const DEFAULT_PRIORITY: Record<ScopeType, number> = {
  user: 100,
  role: 50,
  office: 10,
};

// ─── Field-overrides row type (flat for DataTable) ─────────────────────────────

interface OverrideRow {
  key: string;
  label: string;
  type: string;
  visible: boolean;
  required: boolean;
  defaultValue: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ProfileConfigDialog({
  visible,
  onHide,
  formDefinitionId,
  config,
  formFields,
  onSaved,
}: ProfileConfigDialogProps) {
  const t = useTranslations('formEngine.profiles');
  const tEd = useTranslations('formEngine.editor.profiles');
  const isEdit = Boolean(config);

  // ── Form state ──────────────────────────────────────────────────────────────
  const [scopeType, setScopeType] = useState<ScopeType>('role');
  const [scopeId, setScopeId] = useState('');
  const [priority, setPriority] = useState<number>(DEFAULT_PRIORITY['role']);
  const [overrideRows, setOverrideRows] = useState<OverrideRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Seed state from existing config whenever it changes ──────────────────────
  useEffect(() => {
    if (!visible) return;

    if (config) {
      setScopeType(config.scopeType);
      setScopeId(config.scopeId);
      setPriority(config.priority);
    } else {
      setScopeType('role');
      setScopeId('');
      setPriority(DEFAULT_PRIORITY['role']);
    }
    setError(null);

    // Build override rows from formFields + existing overrides (if edit).
    setOverrideRows(
      formFields.map((f) => {
        const existing = config?.fieldOverrides?.[f.key];
        return {
          key: f.key,
          label: f.label ?? f.key,
          type: f.type,
          visible: existing?.visible ?? true,
          required: existing?.required ?? false,
          defaultValue: existing?.defaultValue ?? '',
        };
      }),
    );
  }, [visible, config, formFields]);

  // ── When scopeType changes auto-adjust the priority default + clear the stale
  //    scopeId so an id picked for another scope can't leak across (new mode). ─
  const handleScopeTypeChange = useCallback(
    (type: ScopeType) => {
      setScopeType(type);
      if (!isEdit) {
        setPriority(DEFAULT_PRIORITY[type]);
        setScopeId('');
      }
    },
    [isEdit],
  );

  // ── Scope-id option lists, fetched lazily per scope type ────────────────────
  // Only enabled while the dialog is visible AND that scope type is selected, so
  // we never load users/roles/offices the user isn't looking at. The option
  // `value` MUST match what the profile-config resolver compares against in
  // `loadProfileConfigs`:
  //   - user   → user id      (scopeId === ctx.user.id)
  //   - role   → role NAME    (scopeId ∈ ctx.user.roles, which are role names)
  //   - office → office id    (scopeId ∈ ctx.user.officeIds)
  const usersQuery = useQuery({
    queryKey: ['form-engine', 'profile-config', 'scope-users'],
    queryFn: () => listAdminUsers({ limit: 100 }),
    enabled: visible && scopeType === 'user',
    staleTime: 60_000,
  });
  const rolesQuery = useQuery({
    queryKey: ['form-engine', 'profile-config', 'scope-roles'],
    queryFn: listRoles,
    enabled: visible && scopeType === 'role',
    staleTime: 60_000,
  });
  const officesQuery = useQuery({
    queryKey: ['form-engine', 'profile-config', 'scope-offices'],
    queryFn: () => listOffices({ limit: 100 }),
    enabled: visible && scopeType === 'office',
    staleTime: 60_000,
  });

  const scopeIdLoading =
    (scopeType === 'user' && usersQuery.isLoading) ||
    (scopeType === 'role' && rolesQuery.isLoading) ||
    (scopeType === 'office' && officesQuery.isLoading);

  const scopeIdOptions = useMemo<Array<{ label: string; value: string }>>(() => {
    let opts: Array<{ label: string; value: string }> = [];
    if (scopeType === 'user') {
      opts = (usersQuery.data?.rows ?? []).map((u) => ({
        value: u.id,
        label:
          u.email ?? (`${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.id),
      }));
    } else if (scopeType === 'role') {
      opts = (rolesQuery.data ?? []).map((r) => ({
        // Resolver matches role by NAME, so the stored value is the role name.
        value: r.name,
        label: r.name,
      }));
    } else if (scopeType === 'office') {
      opts = (officesQuery.data?.rows ?? []).map((o) => ({
        value: o.id,
        label: `${o.code} — ${o.name ?? o.code}`,
      }));
    }
    // In edit mode the stored scopeId may not be in the (lazy / paged) list —
    // keep it selectable by appending a raw fallback option so it still shows.
    if (scopeId && !opts.some((o) => o.value === scopeId)) {
      opts = [...opts, { label: scopeId, value: scopeId }];
    }
    return opts;
  }, [scopeType, usersQuery.data, rolesQuery.data, officesQuery.data, scopeId]);

  // ── Row update helpers ───────────────────────────────────────────────────────
  const updateRow = useCallback(
    (key: string, patch: Partial<OverrideRow>) => {
      setOverrideRows((prev) =>
        prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
      );
    },
    [],
  );

  // ── Build fieldOverrides payload (omit rows that are all-default). ──────────
  const fieldOverridesPayload = useMemo<Record<string, FieldOverride>>(() => {
    const out: Record<string, FieldOverride> = {};
    for (const row of overrideRows) {
      const isDefault =
        row.visible === true &&
        row.required === false &&
        row.defaultValue === '';
      if (!isDefault) {
        out[row.key] = {
          visible: row.visible,
          required: row.required,
          ...(row.defaultValue ? { defaultValue: row.defaultValue } : {}),
        };
      }
    }
    return out;
  }, [overrideRows]);

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    if (!scopeId.trim()) {
      setError(tEd('scopeIdRequired'));
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const base = `/api/form-engine/workbench-forms/${encodeURIComponent(formDefinitionId)}/profile-configs`;
      const url = isEdit ? `${base}/${encodeURIComponent(config!.id)}` : base;
      const method = isEdit ? 'PUT' : 'POST';

      const body: Record<string, unknown> = {
        priority,
        fieldOverrides: fieldOverridesPayload,
        sectionOverrides: {},
      };
      if (!isEdit) {
        body.scopeType = scopeType;
        body.scopeId = scopeId.trim();
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }

      const data = (await res.json()) as ProfileConfig;
      onSaved(data);
      onHide();
    } catch (err) {
      setError(err instanceof Error ? err.message : tEd('unknownError'));
    } finally {
      setSaving(false);
    }
  }, [
    scopeId,
    scopeType,
    priority,
    fieldOverridesPayload,
    formDefinitionId,
    isEdit,
    config,
    onSaved,
    onHide,
    tEd,
  ]);

  // ── Scope type options ───────────────────────────────────────────────────────
  const scopeOptions: Array<{ label: string; value: ScopeType }> = [
    { label: `${t('scopeType')}: ${tEd('scopeUser')}`, value: 'user' },
    { label: `${t('scopeType')}: ${tEd('scopeRole')}`, value: 'role' },
    { label: `${t('scopeType')}: ${tEd('scopeOffice')}`, value: 'office' },
  ];

  // ── Column bodies for the overrides DataTable ────────────────────────────────
  const visibleBody = (row: OverrideRow) => (
    <Checkbox
      checked={row.visible}
      onChange={(e) => updateRow(row.key, { visible: e.checked ?? false })}
    />
  );

  const requiredBody = (row: OverrideRow) => (
    <Checkbox
      checked={row.required}
      onChange={(e) => updateRow(row.key, { required: e.checked ?? false })}
    />
  );

  const defaultValueBody = (row: OverrideRow) => (
    <InputText
      value={row.defaultValue}
      onChange={(e) => updateRow(row.key, { defaultValue: e.target.value })}
      className="fe-pcfg-input-sm"
      placeholder="—"
    />
  );

  const dialogFooter = (
    <div className="fe-pcfg-footer">
      <Button
        label={t('cancel')}
        icon="pi pi-times"
        text
        onClick={onHide}
        disabled={saving}
      />
      <Button
        label={saving ? '…' : t('save')}
        icon="pi pi-check"
        onClick={handleSave}
        loading={saving}
        disabled={saving || !scopeId.trim()}
        className="fe-pcfg-save-btn"
      />
    </div>
  );

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={isEdit ? t('edit') : t('add')}
      footer={dialogFooter}
      modal
      dismissableMask={!saving}
      style={{ width: 'min(760px, 95vw)' }}
      className="fe-pcfg-dialog"
      contentClassName="fe-pcfg-content"
      transitionOptions={{ disabled: true } as object}
    >
      <div className="fe-scope">
        {/* ── Scope row ─────────────────────────────────────────────────────── */}
        <div className="fe-pcfg-row">
          <label className="fe-pcfg-label" htmlFor="pcfg-scope-type">
            {t('scopeType')}
          </label>
          <Dropdown
            id="pcfg-scope-type"
            value={scopeType}
            options={scopeOptions}
            onChange={(e) => handleScopeTypeChange(e.value as ScopeType)}
            disabled={isEdit}
            className="fe-pcfg-dropdown"
          />
        </div>

        <div className="fe-pcfg-row">
          <label className="fe-pcfg-label" htmlFor="pcfg-scope-id">
            {t('scopeId')}
          </label>
          <Dropdown
            id="pcfg-scope-id"
            value={scopeId || null}
            options={scopeIdOptions}
            onChange={(e) => setScopeId((e.value as string | null) ?? '')}
            disabled={isEdit}
            filter
            showClear={!isEdit}
            loading={scopeIdLoading}
            placeholder={tEd('scopeIdPlaceholder')}
            emptyMessage={tEd('scopeIdEmpty')}
            emptyFilterMessage={tEd('scopeIdEmpty')}
            className="fe-pcfg-dropdown"
          />
        </div>

        <div className="fe-pcfg-row">
          <label className="fe-pcfg-label" htmlFor="pcfg-priority">
            {t('priority')}
          </label>
          <InputNumber
            inputId="pcfg-priority"
            value={priority}
            onValueChange={(e) => setPriority(e.value ?? DEFAULT_PRIORITY[scopeType])}
            min={0}
            max={9999}
            showButtons
            className="fe-pcfg-inputnumber"
          />
        </div>

        {/* ── Field overrides table ──────────────────────────────────────────── */}
        {overrideRows.length > 0 && (
          <div className="fe-pcfg-overrides">
            <h4 className="fe-pcfg-overrides-title">{t('fieldOverrides')}</h4>
            <DataTable
              value={overrideRows}
              dataKey="key"
              size="small"
              className="fe-pcfg-overrides-table"
              scrollable
              scrollHeight="320px"
            >
              <Column field="label" header="Field" style={{ minWidth: '140px' }} />
              <Column field="type" header="Type" style={{ width: '80px' }} />
              <Column
                header={t('visible')}
                body={visibleBody}
                style={{ width: '80px', textAlign: 'center' }}
              />
              <Column
                header={t('required')}
                body={requiredBody}
                style={{ width: '90px', textAlign: 'center' }}
              />
              <Column
                header={t('defaultValue')}
                body={defaultValueBody}
                style={{ minWidth: '140px' }}
              />
            </DataTable>
          </div>
        )}

        {error && (
          <p className="fe-pcfg-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </AppDialog>
  );
}
