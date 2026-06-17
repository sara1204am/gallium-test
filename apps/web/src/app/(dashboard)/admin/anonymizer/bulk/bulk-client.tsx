'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/AppDialog';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { ANONYMIZER_FIELDS, type AnonymizerFieldRule } from '@ga10/shared/types/anonymizer';
import { useToast } from '@/context/ToastContext';
import {
  getBulkCandidates,
  enqueueAnonymizerBulk,
  listAnonymizerPresets,
  previewAnonymizerPresetRule,
  type BulkCandidate,
} from '@/lib/api/anonymizer';
import { useGrace } from '../hooks/useGrace';
import { FieldRuleSelector } from '../components/FieldRuleSelector';
import { GraceBanner } from '../components/GraceBanner';
import { PresetsModal } from '../components/PresetsModal';

type Phase = 'idle' | 'fields' | 'grace' | 'running' | 'done';
interface BulkProgress {
  total: number;
  done: number;
  failed: number;
  running: boolean;
}

const BULK_CONFIRM_GROUP = 'anonymizer-bulk-confirm';
const BENE_FIELDS = ANONYMIZER_FIELDS.beneficiary;
const DEFAULT_SEL = new Set(BENE_FIELDS.filter((f) => f.pii).map((f) => f.name));

function Check({ on, danger, onToggle, testid }: { on: boolean; danger?: boolean; onToggle: () => void; testid?: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: styled checkbox renders an icon child; an <input type="checkbox"> cannot host the <i> indicator or the custom styling, so the button+role=checkbox ARIA pattern is used.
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

  const candidatesQuery = useQuery({ queryKey: ['anonymizer', 'bulk', 'candidates'], queryFn: getBulkCandidates });
  const presetsQuery = useQuery({ queryKey: ['anonymizer', 'presets'], queryFn: listAnonymizerPresets });
  const customs = presetsQuery.data?.custom ?? [];

  const rows = candidatesQuery.data?.items ?? [];

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>('idle');
  const [fieldSel, setFieldSel] = useState<Set<string>>(new Set(DEFAULT_SEL));
  const [fieldRules, setFieldRules] = useState<Map<string, AnonymizerFieldRule>>(new Map());
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const selectedList = rows.filter((b) => selected.has(b.id));
  const omitted = selectedList.filter((b) => b.pending);
  const eligible = selectedList.filter((b) => !b.pending);

  const toggleRow = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map((b) => b.id)));

  const toggleField = (name: string) => {
    setFieldSel((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
        setFieldRules((r) => {
          const m = new Map(r);
          m.delete(name);
          return m;
        });
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const changeRule = (rule: AnonymizerFieldRule) => {
    setFieldRules((prev) => {
      const next = new Map(prev);
      if (rule.kind === 'none') {
        next.delete(rule.field);
      } else {
        next.set(rule.field, rule);
      }
      return next;
    });
  };

  const onUsePreset = async (rule: { kind: 'system' | 'custom'; presetId?: string; name: string }) => {
    if (fieldSel.size === 0) {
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
    setFieldRules((prev) => {
      const next = new Map(prev);
      for (const f of fieldSel) {
        next.set(f, { field: f, kind: rule.kind, presetId: rule.presetId });
      }
      return next;
    });
    toast.info(
      t('presets.toast.appliedTitle'),
      t('presets.toast.appliedBody', { name: rule.name, count: fieldSel.size }),
    );
  };

  const openFields = () => {
    if (omitted.length) toast.warn(t('bulk.omittedTitle', { count: omitted.length }), t('bulk.omittedBody'));
    if (eligible.length === 0) return;
    setPhase('fields');
  };

  const toConfirm = () => {
    setPhase('idle');
    confirmDialog({
      group: BULK_CONFIRM_GROUP,
      header: t('confirm.bulkTitle'),
      message: t('confirm.bulkBody', { count: eligible.length }),
      acceptLabel: t('confirm.confirmBulk', { count: eligible.length }),
      rejectLabel: t('confirm.cancel'),
      acceptClassName: 'p-button-danger',
      accept: () => {
        setPhase('grace');
        grace.start(startBulk);
        toast.info(t('grace.startedTitle'), t('grace.startedBodyBulk'));
      },
      reject: () => setPhase('idle'),
    });
  };

  const startBulk = () => {
    setPhase('running');
    const entityIds = eligible.map((e) => e.id);
    const rules: AnonymizerFieldRule[] = Array.from(fieldSel)
      .map((f) => fieldRules.get(f) ?? { field: f, kind: 'none' as const })
      .filter((r) => r.kind !== 'none');
    enqueueAnonymizerBulk({ entityType: 'beneficiary', entityIds, fieldRules: rules })
      .then((res) => {
        const total = res.created.length;
        if (res.skipped.length) toast.warn(t('bulk.omittedTitle', { count: res.skipped.length }), t('bulk.omittedBody'));
        if (total === 0) {
          setPhase('done');
          setProgress({ total: 0, done: 0, failed: 0, running: false });
          return;
        }
        setProgress({ total, done: 0, failed: 0, running: true });
        let done = 0;
        tickRef.current = setInterval(() => {
          done += 1;
          if (done >= total) {
            if (tickRef.current) clearInterval(tickRef.current);
            setProgress({ total, done: total, failed: 0, running: false });
            setPhase('done');
            setSelected(new Set());
            toast.success(t('bulk.completedSummary', { done: total, failed: 0 }));
          } else {
            setProgress({ total, done, failed: 0, running: true });
          }
        }, 900);
      })
      .catch(() => {
        setPhase('idle');
        toast.error(t('job.errorTitle'));
      });
  };

  const cancelGrace = () => {
    grace.cancel();
    setPhase('idle');
    toast.info(t('grace.cancelledBulk'));
  };

  const clearSelection = () => {
    setSelected(new Set());
    setPhase('idle');
  };

  const pct = progress && progress.total ? Math.round(((progress.done + progress.failed) / progress.total) * 100) : 0;
  const pending = progress ? progress.total - progress.done - progress.failed - (progress.running ? 1 : 0) : 0;

  return (
    <div className="az az--fill">
      <ConfirmDialog group={BULK_CONFIRM_GROUP} pt={{ root: { className: "g-confirm" } }} />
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

      <div className="card card--fill">
        <div className="card__head">
          <i className="pi pi-users" style={{ color: 'var(--text-muted)', fontSize: 17 }} />
          <div className="grow">
            <h3 className="card__title">{t('bulk.listTitle')}</h3>
            <p className="card__subtitle">{t('bulk.listSubtitle', { count: rows.length })}</p>
          </div>
        </div>
        <div className="table-wrap table-wrap--scroll">
          <table className="data">
            <thead>
              <tr>
                <th style={{ width: 44 }}>
                  <Check on={allSelected} onToggle={toggleAll} testid="select-all-checkbox" />
                </th>
                <th>{t('bulk.columns.name')}</th>
                <th>{t('bulk.columns.email')}</th>
                <th>{t('bulk.columns.office')}</th>
                <th>{t('bulk.columns.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b: BulkCandidate) => {
                const on = selected.has(b.id);
                return (
                  <tr key={b.id} className={on ? 'is-selected' : ''}>
                    <td>
                      <Check on={on} onToggle={() => toggleRow(b.id)} testid={`row-checkbox-${b.id}`} />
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

      {selected.size > 0 && !grace.active && phase !== 'running' && (
        <div style={{ position: 'fixed', left: '50%', bottom: 26, transform: 'translateX(-50%)', zIndex: 120 }}>
          <div className="bulk-toolbar" data-testid="bulk-toolbar">
            <span className="bulk-toolbar__count">{t('bulk.selectedN', { count: selected.size })}</span>
            <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.2)' }} />
            <button type="button" className="btn btn--danger btn--sm" data-testid="bulk-anonymize-btn" onClick={openFields}>
              <i className="pi pi-lock" />
              {t('bulk.anonymizeSelected')}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              data-testid="bulk-clear-btn"
              style={{ color: 'rgba(255,255,255,0.8)' }}
              onClick={clearSelection}
            >
              <i className="pi pi-times" />
              {t('bulk.clearSelection')}
            </button>
          </div>
        </div>
      )}

      <AppDialog
        visible={phase === 'fields'}
        onHide={() => setPhase('idle')}
        header={t('bulk.fieldsTitle')}
        modal
        style={{ width: 600, maxWidth: '95vw' }}
        data-testid="bulk-field-modal"
      >
        <div className="az">
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            {t('bulk.fieldsNote', { count: eligible.length, type: 'beneficiary' })}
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
            {BENE_FIELDS.map((f) => {
              const on = fieldSel.has(f.name);
              const rule = fieldRules.get(f.name) ?? { field: f.name, kind: 'none' as const };
              return (
                <label key={f.name} className={`field-row${on ? ' field-row--on' : ''}`} style={{ padding: '9px 12px' }}>
                  <Check on={on} danger onToggle={() => toggleField(f.name)} testid={`bulk-field-${f.name}`} />
                  <span className="field-row__name">{f.name}</span>
                  <span className="field-row__spacer" />
                  {on && (
                    <FieldRuleSelector
                      field={f.name}
                      rule={rule}
                      customs={customs}
                      onChange={changeRule}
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
            <div>{t('bulk.redactCount', { fields: fieldSel.size, entities: eligible.length })}</div>
          </div>
          <div className="row row--between" style={{ marginTop: 18 }}>
            <button type="button" className="btn btn--outline" onClick={() => setPhase('idle')}>
              {t('confirm.cancel')}
            </button>
            <button type="button" className="btn btn--danger" disabled={fieldSel.size === 0} onClick={toConfirm}>
              <i className="pi pi-lock" />
              {t('confirm.confirmBulk', { count: eligible.length })}
            </button>
          </div>
        </div>
      </AppDialog>

      <PresetsModal
        visible={presetsOpen}
        onHide={() => setPresetsOpen(false)}
        onUse={onUsePreset}
      />
    </div>
  );
}
