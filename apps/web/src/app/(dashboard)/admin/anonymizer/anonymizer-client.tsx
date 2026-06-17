'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import type { AnonymizerEntityType, AnonymizerFieldRule } from '@ga10/shared/types/anonymizer';
import { useToast } from '@/context/ToastContext';
import { useSession } from '@/hooks/useSession';
import {
  getAnonymizerLogs,
  getAnonymizerStats,
  getEntityFields,
  detectAiFields,
  enqueueAnonymizerJob,
  listAnonymizerPresets,
  previewAnonymizerPresetRule,
  AnonymizerApiError,
  type AnonymizerFieldPreview,
  type EntitySearchResult,
} from '@/lib/api/anonymizer';
import { useGrace } from './hooks/useGrace';
import { useAnonymizerJob } from './hooks/useAnonymizerJob';
import { Step1Entity } from './components/Step1Entity';
import { Step2Fields } from './components/Step2Fields';
import { WizardHeader } from './components/WizardHeader';
import { GraceBanner } from './components/GraceBanner';
import { ProgressPanel } from './components/ProgressPanel';
import { AuditLog } from './components/AuditLog';
import { StatsDashboard } from './components/StatsDashboard';
import { PresetsModal } from './components/PresetsModal';

const ANON_CONFIRM_GROUP = 'anonymizer-confirm';

export function AnonymizerClient(): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useSession();
  // Execute is super_admin-only (server enforces it). Gate the run client-side so
  // an admin isn't led through the wizard into a 403 (mirrors the bulk flow).
  const canExecute = !!user?.roles?.includes('super_admin');

  const [entityType, setEntityType] = useState<AnonymizerEntityType>('beneficiary');
  const [entity, setEntity] = useState<EntitySearchResult | null>(null);
  const [useAI, setUseAI] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [detecting, setDetecting] = useState(false);
  const [fields, setFields] = useState<AnonymizerFieldPreview[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detectedAI, setDetectedAI] = useState<Set<string>>(new Set());
  const [fieldRules, setFieldRules] = useState<Map<string, AnonymizerFieldRule>>(new Map());

  const [filter, setFilter] = useState<'all' | 'FAILED'>('all');
  const [visible, setVisible] = useState(10);
  const [presetsOpen, setPresetsOpen] = useState(false);

  const grace = useGrace();
  const job = useAnonymizerJob();

  const logsQuery = useQuery({ queryKey: ['anonymizer', 'logs'], queryFn: () => getAnonymizerLogs({ limit: 100 }) });
  const statsQuery = useQuery({ queryKey: ['anonymizer', 'stats'], queryFn: getAnonymizerStats });
  const presetsQuery = useQuery({ queryKey: ['anonymizer', 'presets'], queryFn: listAnonymizerPresets });

  const rows = logsQuery.data?.items ?? [];
  const filteredCount = rows.filter((r) => filter === 'all' || r.status === 'FAILED').length;
  const customs = presetsQuery.data?.custom ?? [];

  const refetchAll = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['anonymizer'] });
  }, [qc]);

  const resetForm = useCallback(() => {
    setStep(1);
    setEntity(null);
    setUseAI(false);
    setFields([]);
    setSelected(new Set());
    setDetectedAI(new Set());
    setFieldRules(new Map());
  }, []);

  const applyDetected = (loaded: AnonymizerFieldPreview[], ai: Set<string>, sel: Set<string>) => {
    setFields(loaded);
    setDetectedAI(ai);
    setSelected(sel);
    setFieldRules(new Map());
    setStep(2);
  };

  const detect = async () => {
    if (!entity) return;
    setDetecting(true);
    try {
      const { fields: loaded } = await getEntityFields(entityType, entity.id);
      if (useAI) {
        const { aiFields } = await detectAiFields(entityType, loaded.map((f) => f.name));
        const ai = new Set(aiFields);
        applyDetected(loaded, ai, new Set(aiFields));
        toast.info(t('step1.aiDone'), t('step1.aiDoneBody', { count: ai.size }));
      } else {
        applyDetected(loaded, new Set(), new Set(loaded.filter((f) => f.pii).map((f) => f.name)));
      }
    } catch {
      toast.error(t('step1.detectError'));
    } finally {
      setDetecting(false);
    }
  };

  const toggleField = (name: string) => {
    setSelected((prev) => {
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

  // Called by PresetsModal "Use" button — applies the chosen rule to all selected fields.
  const onUsePreset = async (rule: { kind: 'system' | 'custom'; presetId?: string; name: string }) => {
    if (selected.size === 0) {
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
      for (const f of selected) {
        next.set(f, { field: f, kind: rule.kind, presetId: rule.presetId });
      }
      return next;
    });
    toast.info(
      t('presets.toast.appliedTitle'),
      t('presets.toast.appliedBody', { name: rule.name, count: selected.size }),
    );
  };

  const runJob = () => {
    if (!entity) return;
    // Every selected field is redacted: with its preset value when assigned,
    // otherwise the worker applies the per-type default redaction (`kind: 'none'`).
    const rules: AnonymizerFieldRule[] = Array.from(selected).map(
      (f) => fieldRules.get(f) ?? { field: f, kind: 'none' as const },
    );
    enqueueAnonymizerJob({ entityType, entityId: entity.id, fieldRules: rules })
      .then(({ jobId }) => {
        job.start({
          jobId,
          onDone: () => {
            refetchAll();
            toast.success(t('job.successTitle'), t('job.successBody', { count: rules.length }));
            setTimeout(() => {
              job.reset();
              resetForm();
            }, 1400);
          },
          onFail: () => {
            refetchAll();
            toast.error(t('job.errorTitle'), t('job.errorBody'));
            setTimeout(() => job.reset(), 1400);
          },
        });
      })
      .catch((e: unknown) => {
        if (e instanceof AnonymizerApiError && e.code === 'duplicate_pending_job') {
          toast.warn(t('job.duplicateTitle'), t('job.duplicateBody'));
        } else {
          toast.error(t('job.errorTitle'));
        }
      });
  };

  const anonymize = () => {
    if (!entity || !canExecute) return;
    confirmDialog({
      group: ANON_CONFIRM_GROUP,
      header: t('confirm.title'),
      message: t('confirm.body', { count: selected.size, type: t(`entityTypes.${entityType}`), id: entity.id }),
      acceptLabel: t('confirm.confirm'),
      rejectLabel: t('confirm.cancel'),
      acceptClassName: 'p-button-danger',
      accept: () => {
        grace.start(runJob);
        toast.info(t('grace.startedTitle'), t('grace.startedBody'));
      },
    });
  };

  const cancelGrace = () => {
    grace.cancel();
    toast.info(t('grace.cancelled'));
  };

  return (
    <div className="az">
      <ConfirmDialog group={ANON_CONFIRM_GROUP} pt={{ root: { className: "g-confirm" } }} />
      <div className="breadcrumb">
        <Link href="/admin">Gallium</Link>
        <i className="pi pi-chevron-right" />
        <Link href="/admin">Admin</Link>
        <i className="pi pi-chevron-right" />
        <span>{t('breadcrumb')}</span>
      </div>
      <div className="page-head">
        <div className="page-head__icon">
          <i className="pi pi-lock" />
        </div>
        <div className="grow">
          <h1 className="page-title">{t('title')}</h1>
        </div>
        <button
          type="button"
          className="btn btn--outline btn--sm"
          onClick={() => setPresetsOpen(true)}
          data-testid="open-presets-btn"
        >
          <i className="pi pi-bookmark" />
          {t('presets.button')}
        </button>
        <Link href="/admin/anonymizer/bulk" className="btn btn--outline btn--sm" data-testid="goto-bulk">
          <i className="pi pi-users" />
          {t('bulk.title')}
        </Link>
      </div>

      {user && !canExecute && (
        <div className="banner banner--amber" style={{ marginBottom: 18 }} data-testid="anonymizer-readonly-notice">
          <i className="pi pi-lock" />
          <div>{t('bulk.requiresSuperAdmin')}</div>
        </div>
      )}

      <div className="section-gap">
        <StatsDashboard
          stats={statsQuery.data ?? null}
          onViewAll={() => {
            setFilter('all');
            setVisible(10);
          }}
          onViewFailed={() => setFilter('FAILED')}
        />

        <div className="az-split">
          <div className="card">
            <div className="card__head">
              <span className="card__step-no" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <i className="pi pi-sliders-h" />
              </span>
              <div className="grow">
                <h3 className="card__title">{t('anonymizeRecord')}</h3>
                <p className="card__subtitle">{t('anonymizeRecordSub')}</p>
              </div>
            </div>
            <div className="card__body">
              <WizardHeader step={step} canStep2={fields.length > 0} onGoto={setStep} />
              {step === 1 ? (
                <div>
                  <Step1Entity
                    entityType={entityType}
                    onEntityType={setEntityType}
                    entity={entity}
                    onEntity={setEntity}
                    useAI={useAI}
                    onUseAI={setUseAI}
                    busy={detecting}
                  />
                  <div className="row" style={{ justifyContent: 'flex-end', marginTop: 22 }}>
                    <button
                      type="button"
                      className="btn btn--primary"
                      data-testid="detect-btn"
                      disabled={!entity || detecting}
                      onClick={() => void detect()}
                    >
                      {detecting && <span className="spinner" />}
                      {t('step1.detect')}
                      <i className="pi pi-arrow-right" />
                    </button>
                  </div>
                </div>
              ) : (
                entity && (
                  <div className="slide-step">
                    <Step2Fields
                      entity={entity}
                      entityType={entityType}
                      fields={fields}
                      selected={selected}
                      onToggle={toggleField}
                      detectedAI={detectedAI}
                      fieldRules={fieldRules}
                      onChangeRule={changeRule}
                      customs={customs}
                    />
                    <div className="row row--between" style={{ marginTop: 20 }}>
                      <button type="button" className="btn btn--outline" data-testid="back-btn" onClick={() => setStep(1)}>
                        <i className="pi pi-arrow-left" />
                        {t('wizard.back')}
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger"
                        data-testid="anonymize-btn"
                        disabled={selected.size === 0 || grace.active || !canExecute}
                        title={canExecute ? undefined : t('bulk.requiresSuperAdmin')}
                        onClick={anonymize}
                      >
                        <i className="pi pi-lock" />
                        {t('step2.anonymizeN', { count: selected.size })}
                      </button>
                    </div>
                  </div>
                )
              )}

              {grace.active && (
                <div style={{ marginTop: 18 }} data-testid="grace-banner">
                  <GraceBanner secs={grace.secs} paused={grace.paused} onCancel={cancelGrace} onResume={grace.resume} />
                </div>
              )}
              {job.job && (
                <div style={{ marginTop: 18 }} data-testid="job-progress">
                  <ProgressPanel job={job.job} />
                </div>
              )}
            </div>
          </div>

          <AuditLog
            rows={rows}
            filter={filter}
            onSetFilter={(f) => {
              setFilter(f);
              setVisible(10);
            }}
            onRefresh={() => {
              setVisible(10);
              setFilter('all');
              void logsQuery.refetch();
              toast.info(t('audit.updated'));
            }}
            refreshing={logsQuery.isFetching}
            visible={visible}
            onLoadMore={() => setVisible((v) => v + 10)}
            hasMore={visible < filteredCount}
            state={logsQuery.isError ? 'error' : 'ready'}
          />
        </div>
      </div>

      <PresetsModal
        visible={presetsOpen}
        onHide={() => setPresetsOpen(false)}
        onUse={onUsePreset}
      />
    </div>
  );
}
