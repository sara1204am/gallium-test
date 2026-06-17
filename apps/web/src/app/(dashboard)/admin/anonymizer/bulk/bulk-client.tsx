'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/AppDialog';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import {
  ANONYMIZER_ENTITY_TYPES,
  ANONYMIZER_ENTITY_TYPE_META,
  ANONYMIZER_FIELDS,
  type AnonymizerEntityType,
} from '@ga10/shared/types/anonymizer';
import { useToast } from '@/context/ToastContext';
import { useSession } from '@/hooks/useSession';
import {
  getBulkCandidates,
  enqueueAnonymizerBulk,
  listAnonymizerPresets,
  previewAnonymizerPresetRule,
  type BulkCandidate,
} from '@/lib/api/anonymizer';
import { useGrace } from '../hooks/useGrace';
import { useBulkTablesState } from '../hooks/useBulkTablesState';
import { FieldRuleSelector } from '../components/FieldRuleSelector';
import { GraceBanner } from '../components/GraceBanner';
import { PresetsModal } from '../components/PresetsModal';

type Phase = 'idle' | 'grace' | 'running' | 'done';
interface BulkProgress {
  total: number;
  done: number;
  failed: number;
  running: boolean;
}

const BULK_CONFIRM_GROUP = 'anonymizer-bulk-confirm';
const TYPES = ANONYMIZER_ENTITY_TYPES;

function Check({ on, danger, onToggle, testid }: { on: boolean; danger?: boolean; onToggle: () => void; testid?: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: styled tri-state checkbox control; the .checkbox visual treatment can't apply to a native <input>
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      data-testid={testid}
      className={`checkbox${danger ? ' checkbox--danger' : ''}${on ? ' checkbox--on' : ''}`}
      onClick={(e) => {
        e.preventDefault();
        onToggle();
      }}
    >
      <i className="pi pi-check" />
    </button>
  );
}

export function BulkClient(): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const toast = useToast();
  const grace = useGrace();
  const st = useBulkTablesState();
  const { user } = useSession();
  // Execute is super_admin-only (server enforces it in enqueueBulkService). Gate
  // the run action client-side so an admin isn't led to a 403 after configuring.
  const canExecute = !!user?.roles?.includes('super_admin');

  const [active, setActive] = useState<AnonymizerEntityType>('beneficiary');
  const [visited, setVisited] = useState<Set<AnonymizerEntityType>>(new Set(['beneficiary']));
  const [fieldsType, setFieldsType] = useState<AnonymizerEntityType | null>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const presetsQuery = useQuery({ queryKey: ['anonymizer', 'presets'], queryFn: listAnonymizerPresets });
  const customs = presetsQuery.data?.custom ?? [];

  // One lazy query per table — fetched once the table has been visited.
  const qBene = useQuery({
    queryKey: ['anonymizer', 'bulk', 'candidates', 'beneficiary'],
    queryFn: () => getBulkCandidates('beneficiary'),
    enabled: visited.has('beneficiary'),
  });
  const qUser = useQuery({
    queryKey: ['anonymizer', 'bulk', 'candidates', 'user'],
    queryFn: () => getBulkCandidates('user'),
    enabled: visited.has('user'),
  });
  const qOffice = useQuery({
    queryKey: ['anonymizer', 'bulk', 'candidates', 'office'],
    queryFn: () => getBulkCandidates('office'),
    enabled: visited.has('office'),
  });
  const queries: Record<AnonymizerEntityType, typeof qBene> = {
    beneficiary: qBene,
    user: qUser,
    office: qOffice,
  };
  const rowsFor = (type: AnonymizerEntityType): BulkCandidate[] => queries[type].data?.items ?? [];

  const activeRows = rowsFor(active);
  const activeState = st.byType[active];
  const activeSelectedCount = activeRows.filter((r) => activeState.selectedRows.has(r.id)).length;
  const allActiveSelected = activeRows.length > 0 && activeSelectedCount === activeRows.length;
  const configuredTypes = TYPES.filter((type) => st.isConfigured(type, rowsFor(type)));
  const anyConfigured = configuredTypes.length > 0;

  const selectTab = (type: AnonymizerEntityType) => {
    setActive(type);
    setVisited((prev) => (prev.has(type) ? prev : new Set(prev).add(type)));
  };

  const typeLabel = (type: AnonymizerEntityType) => t(`entityTypes.${type}`);

  const openFields = (type: AnonymizerEntityType) => {
    const omitted = st.pendingCount(type, rowsFor(type));
    if (omitted) toast.warn(t('bulk.omittedTitle', { count: omitted }), t('bulk.omittedBody'));
    setFieldsType(type);
  };

  const onUsePreset = async (rule: { kind: 'system' | 'custom'; presetId?: string; name: string }) => {
    if (!fieldsType) return;
    if (st.byType[fieldsType].fieldSel.size === 0) {
      toast.info(t('presets.toast.appliedNoFields'), t('presets.toast.appliedNoFieldsBody', { name: rule.name }));
      return;
    }
    if (rule.kind === 'custom' && rule.presetId) {
      try {
        const custom = customs.find((c) => c.id === rule.presetId);
        if (custom) await previewAnonymizerPresetRule(custom.rule);
      } catch {
        toast.error(t('presets.toast.presetMissing'), t('presets.toast.errorBody', { name: rule.name }));
        return;
      }
    }
    st.applyRuleToSelected(fieldsType, { kind: rule.kind, presetId: rule.presetId });
    toast.info(
      t('presets.toast.appliedTitle'),
      t('presets.toast.appliedBody', { name: rule.name, count: st.byType[fieldsType].fieldSel.size }),
    );
  };

  const toConfirm = () => {
    if (!canExecute) return;
    const types = TYPES.filter((type) => st.isConfigured(type, rowsFor(type)));
    if (types.length === 0) return;
    const totalEntities = types.reduce((sum, type) => sum + st.eligibleIds(type, rowsFor(type)).length, 0);
    confirmDialog({
      group: BULK_CONFIRM_GROUP,
      header: t('confirm.bulkTitle'),
      message: t('confirm.bulkBody', { count: totalEntities }),
      acceptLabel: t('confirm.confirmBulk', { count: totalEntities }),
      rejectLabel: t('confirm.cancel'),
      acceptClassName: 'p-button-danger',
      accept: () => {
        setPhase('grace');
        grace.start(startBulk);
        toast.info(t('grace.startedTitle'), t('grace.startedBodyBulk'));
      },
    });
  };

  const startBulk = async () => {
    setPhase('running');
    const types = TYPES.filter((type) => st.isConfigured(type, rowsFor(type)));
    let total = 0;
    let skippedTotal = 0;
    const failures: AnonymizerEntityType[] = [];

    for (const type of types) {
      const entityIds = st.eligibleIds(type, rowsFor(type));
      const fieldRules = st.builtRules(type);
      if (entityIds.length === 0 || fieldRules.length === 0) continue;
      try {
        const res = await enqueueAnonymizerBulk({ entityType: type, entityIds, fieldRules });
        total += res.created.length;
        skippedTotal += res.skipped.length;
      } catch {
        failures.push(type);
      }
    }

    if (skippedTotal) toast.warn(t('bulk.omittedTitle', { count: skippedTotal }), t('bulk.omittedBody'));
    if (failures.length) toast.error(t('bulk.tableFailed', { types: failures.map(typeLabel).join(', ') }));

    if (total === 0) {
      setPhase('done');
      setProgress({ total: 0, done: 0, failed: 0, running: false });
      if (failures.length === 0) st.reset();
      return;
    }

    // Visual ticker over the combined total across all tables.
    setProgress({ total, done: 0, failed: 0, running: true });
    let done = 0;
    tickRef.current = setInterval(() => {
      done += 1;
      if (done >= total) {
        if (tickRef.current) clearInterval(tickRef.current);
        setProgress({ total, done: total, failed: 0, running: false });
        setPhase('done');
        st.reset();
        toast.success(t('bulk.completedSummary', { done: total, failed: 0 }));
      } else {
        setProgress({ total, done, failed: 0, running: true });
      }
    }, 900);
  };

  const cancelGrace = () => {
    grace.cancel();
    setPhase('idle');
    toast.info(t('grace.cancelledBulk'));
  };

  const pct = progress && progress.total ? Math.round(((progress.done + progress.failed) / progress.total) * 100) : 0;
  const pending = progress ? progress.total - progress.done - progress.failed - (progress.running ? 1 : 0) : 0;

  const fieldsForModal = fieldsType ? ANONYMIZER_FIELDS[fieldsType] : [];
  const fieldsState = fieldsType ? st.byType[fieldsType] : null;
  const fieldsEligible = fieldsType ? st.eligibleIds(fieldsType, rowsFor(fieldsType)).length : 0;

  return (
    <div className="az az--fill">
      <ConfirmDialog group={BULK_CONFIRM_GROUP} pt={{ root: { className: 'g-confirm' } }} />
      <div className="breadcrumb">
        <Link href="/admin/anonymizer">Gallium</Link>
        <i className="pi pi-chevron-right" />
        <Link href="/admin/anonymizer">Anonymizer</Link>
        <i className="pi pi-chevron-right" />
        <span>{t('bulk.breadcrumb')}</span>
      </div>
      <div className="page-head">
        <div className="page-head__icon">
          <i className="pi pi-users" />
        </div>
        <div className="grow">
          <h1 className="page-title">{t('bulk.title')}</h1>
          <p className="page-subtitle">{t('bulk.subtitle')}</p>
        </div>
      </div>

      {user && !canExecute && (
        <div className="banner banner--amber" style={{ marginBottom: 18 }} data-testid="bulk-readonly-notice">
          <i className="pi pi-lock" />
          <div>{t('bulk.requiresSuperAdmin')}</div>
        </div>
      )}

      {progress && (
        <div className="card fade-in" data-testid="bulk-progress" style={{ padding: 18, marginBottom: 18 }}>
          <div className="row row--between" style={{ marginBottom: 12 }}>
            <div className="row" style={{ gap: 10 }}>
              {progress.running && <span className="spinner spinner--dark" />}
              {!progress.running && <i className="pi pi-check-circle" style={{ color: 'var(--success)', fontSize: 18 }} />}
              <span style={{ fontWeight: 600 }}>
                {progress.running
                  ? t('bulk.processing', { current: progress.done + progress.failed + 1, total: progress.total })
                  : t('bulk.completed', { done: progress.done, failed: progress.failed })}
              </span>
            </div>
            <span className="mono muted">{pct}%</span>
          </div>
          <div className="progress-track">
            <div className={`progress-bar progress-bar--${progress.running ? 'blue' : 'green'}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="row" style={{ gap: 16, marginTop: 12, fontSize: 12.5 }}>
            <span><b className="mono">{progress.done}</b> <span className="muted">{t('bulk.counters.done')}</span></span>
            <span><b className="mono">{progress.running ? 1 : 0}</b> <span className="muted">{t('bulk.counters.running')}</span></span>
            <span><b className="mono">{pending < 0 ? 0 : pending}</b> <span className="muted">{t('bulk.counters.pending')}</span></span>
            <span><b className="mono">{progress.failed}</b> <span className="muted">{t('bulk.counters.failed')}</span></span>
          </div>
        </div>
      )}

      {grace.active && (
        <div data-testid="grace-banner" style={{ marginBottom: 18 }}>
          <GraceBanner secs={grace.secs} paused={grace.paused} onCancel={cancelGrace} onResume={grace.resume} />
        </div>
      )}

      {/* Table selector */}
      <div className="row" style={{ gap: 8, marginBottom: 6, flexWrap: 'wrap' }} data-testid="bulk-table-tabs">
        {TYPES.map((type) => {
          const meta = ANONYMIZER_ENTITY_TYPE_META.find((m) => m.value === type)!;
          const count = rowsFor(type).filter((r) => st.byType[type].selectedRows.has(r.id)).length;
          const configured = st.isConfigured(type, rowsFor(type));
          return (
            <button
              key={type}
              type="button"
              data-testid={`bulk-tab-${type}`}
              className={`btn btn--sm ${active === type ? '' : 'btn--outline'}`}
              onClick={() => selectTab(type)}
            >
              <i className={`pi ${meta.icon}`} />
              {typeLabel(type)}
              {count > 0 && <span className="badge badge--outline" style={{ marginInlineStart: 6 }}>{count}</span>}
              {configured && <i className="pi pi-check-circle" style={{ color: 'var(--success)', marginInlineStart: 4 }} />}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 0, marginBottom: 14 }}>{t('bulk.tablesHint')}</p>

      <div className="card card--fill">
        <div className="card__head">
          <i className={`pi ${ANONYMIZER_ENTITY_TYPE_META.find((m) => m.value === active)!.icon}`} style={{ color: 'var(--text-muted)', fontSize: 17 }} />
          <div className="grow">
            <h3 className="card__title">{typeLabel(active)}</h3>
            <p className="card__subtitle">{t('bulk.listSubtitle', { count: activeRows.length })}</p>
          </div>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            data-testid="bulk-configure-btn"
            disabled={activeSelectedCount === 0}
            onClick={() => openFields(active)}
          >
            <i className="pi pi-sliders-h" />
            {t('bulk.configureFields')}
          </button>
        </div>
        <div className="table-wrap table-wrap--scroll">
          <table className="data">
            <thead>
              <tr>
                <th style={{ width: 44 }}>
                  <Check
                    on={allActiveSelected}
                    onToggle={() => st.setAllRows(active, allActiveSelected ? null : activeRows.map((b) => b.id))}
                    testid="select-all-checkbox"
                  />
                </th>
                <th>{t('bulk.columns.name')}</th>
                <th>{t('bulk.columns.email')}</th>
                <th>{t('bulk.columns.office')}</th>
                <th>{t('bulk.columns.status')}</th>
              </tr>
            </thead>
            <tbody>
              {activeRows.map((b: BulkCandidate) => {
                const on = activeState.selectedRows.has(b.id);
                return (
                  <tr key={b.id} className={on ? 'is-selected' : ''}>
                    <td>
                      <Check on={on} onToggle={() => st.toggleRow(active, b.id)} testid={`row-checkbox-${b.id}`} />
                    </td>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <span className="audit__by-avatar">
                          {b.name.split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?'}
                        </span>
                        <div>
                          <div style={{ fontWeight: 600 }}>{b.name}</div>
                          <div className="mono muted" style={{ fontSize: 11 }}>{b.id}</div>
                        </div>
                        {b.pending && (
                          <span className="badge st-pending" style={{ marginLeft: 4 }}>
                            <i className="pi pi-clock" />
                            {t('bulk.queued')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="muted">{b.email}</td>
                    <td>{b.office && <span className="badge badge--outline">{b.office}</span>}</td>
                    <td>
                      <span className={`badge ${b.status === 'active' ? 'st-done' : b.status === 'pending' ? 'st-pending' : 'st-queued'}`}>
                        {b.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {anyConfigured && !grace.active && phase !== 'running' && (
        <div style={{ position: 'fixed', left: '50%', bottom: 26, transform: 'translateX(-50%)', zIndex: 120 }}>
          <div className="bulk-toolbar" data-testid="bulk-toolbar">
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              {configuredTypes.map((type) => (
                <span key={type} className="bulk-toolbar__count">
                  {typeLabel(type)}:{' '}
                  {t('bulk.tableSummary', {
                    rows: st.eligibleIds(type, rowsFor(type)).length,
                    fields: st.builtRules(type).length,
                  })}
                </span>
              ))}
            </div>
            <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.2)' }} />
            <button
              type="button"
              className="btn btn--danger btn--sm"
              data-testid="bulk-anonymize-btn"
              disabled={!canExecute}
              title={canExecute ? undefined : t('bulk.requiresSuperAdmin')}
              onClick={toConfirm}
            >
              <i className="pi pi-lock" />
              {t('bulk.runConfigured')}
            </button>
          </div>
        </div>
      )}

      <AppDialog
        visible={fieldsType !== null}
        onHide={() => setFieldsType(null)}
        header={fieldsType ? t('bulk.configureFor', { type: typeLabel(fieldsType) }) : ''}
        modal
        style={{ width: 600, maxWidth: '95vw' }}
        data-testid="bulk-field-modal"
      >
        {fieldsType && fieldsState && (
          <div className="az">
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              {t('bulk.fieldsNote', { count: fieldsEligible, type: typeLabel(fieldsType) })}
            </p>
            <div className="row" style={{ gap: 8, marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                data-testid="bulk-presets-btn"
                onClick={() => setPresetsOpen(true)}
              >
                <i className="pi pi-bookmark" />
                {t('presets.button')}
              </button>
              <span className="muted" style={{ fontSize: 12 }}>
                {t('step2.applyToAllHint')}
              </span>
            </div>
            <div className="stack field-list" style={{ maxHeight: 260, overflowY: 'auto', paddingRight: 4 }}>
              {fieldsForModal.map((f) => {
                const on = fieldsState.fieldSel.has(f.name);
                const rule = fieldsState.fieldRules.get(f.name) ?? { field: f.name, kind: 'none' as const };
                return (
                  <label key={f.name} className={`field-row${on ? ' field-row--on' : ''}`} style={{ padding: '9px 12px' }}>
                    <Check on={on} danger onToggle={() => st.toggleField(fieldsType, f.name)} testid={`bulk-field-${f.name}`} />
                    <span className="field-row__name">{f.name}</span>
                    <span className="field-row__spacer" />
                    {on && (
                      <FieldRuleSelector
                        field={f.name}
                        rule={rule}
                        customs={customs}
                        onChange={(r) => st.changeRule(fieldsType, r)}
                        testId={`bulk-field-rule-${f.name}`}
                      />
                    )}
                    <span className="field-row__value">{f.pii ? 'PII' : ''}</span>
                  </label>
                );
              })}
            </div>
            <div className="banner banner--danger" style={{ marginTop: 16 }}>
              <i className="pi pi-exclamation-triangle" />
              <div>{t('bulk.redactCount', { fields: st.builtRules(fieldsType).length, entities: fieldsEligible })}</div>
            </div>
            <div className="row row--between" style={{ marginTop: 18 }}>
              <button type="button" className="btn btn--outline" data-testid="bulk-field-cancel" onClick={() => setFieldsType(null)}>
                {t('confirm.cancel')}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                data-testid="bulk-field-done"
                disabled={st.builtRules(fieldsType).length === 0}
                onClick={() => setFieldsType(null)}
              >
                <i className="pi pi-check" />
                {t('bulk.done')}
              </button>
            </div>
          </div>
        )}
      </AppDialog>

      <PresetsModal visible={presetsOpen} onHide={() => setPresetsOpen(false)} onUse={onUsePreset} />
    </div>
  );
}
