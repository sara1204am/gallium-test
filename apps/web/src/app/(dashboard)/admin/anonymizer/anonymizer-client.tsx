'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { fieldNamesFor, type AnonymizerEntityType, type AnonymizerTemplate } from '@ga10/shared/types/anonymizer';
import { useToast } from '@/context/ToastContext';
import {
  getAnonymizerLogs,
  getAnonymizerStats,
  getEntityFields,
  detectAiFields,
  enqueueAnonymizerJob,
  searchEntities,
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

// Unique group so confirmDialog() targets ONLY this instance, not the app-wide
// bare <ConfirmDialog/> (e.g. BugReporter) — avoids a duplicated dialog.
const ANON_CONFIRM_GROUP = 'anonymizer-confirm';

export function AnonymizerClient(): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const toast = useToast();
  const qc = useQueryClient();

  const [entityType, setEntityType] = useState<AnonymizerEntityType>('beneficiary');
  const [entity, setEntity] = useState<EntitySearchResult | null>(null);
  const [useAI, setUseAI] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [detecting, setDetecting] = useState(false);
  const [fields, setFields] = useState<AnonymizerFieldPreview[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detectedAI, setDetectedAI] = useState<Set<string>>(new Set());
  const [activeTpl, setActiveTpl] = useState<string | null>(null);

  const [filter, setFilter] = useState<'all' | 'FAILED'>('all');
  const [visible, setVisible] = useState(10);

  const grace = useGrace();
  const job = useAnonymizerJob();

  const logsQuery = useQuery({ queryKey: ['anonymizer', 'logs'], queryFn: () => getAnonymizerLogs({ limit: 100 }) });
  const statsQuery = useQuery({ queryKey: ['anonymizer', 'stats'], queryFn: getAnonymizerStats });

  const rows = logsQuery.data?.items ?? [];
  const filteredCount = rows.filter((r) => filter === 'all' || r.status === 'FAILED').length;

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
    setActiveTpl(null);
  }, []);

  const applyDetected = (loaded: AnonymizerFieldPreview[], ai: Set<string>, sel: Set<string>) => {
    setFields(loaded);
    setDetectedAI(ai);
    setSelected(sel);
    setActiveTpl(null);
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

  const loadExample = async () => {
    setDetecting(true);
    try {
      const { items } = await searchEntities('beneficiary', 'a');
      const demo = items[0];
      if (!demo) {
        toast.info(t('step1.noResults'));
        return;
      }
      setEntityType('beneficiary');
      setEntity(demo);
      setUseAI(false);
      const { fields: loaded } = await getEntityFields('beneficiary', demo.id);
      applyDetected(loaded, new Set(), new Set(loaded.filter((f) => f.pii).map((f) => f.name)));
    } catch {
      toast.error(t('step1.detectError'));
    } finally {
      setDetecting(false);
    }
  };

  const toggleField = (name: string) => {
    setActiveTpl(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const applyTpl = (tpl: AnonymizerTemplate) => {
    setActiveTpl(tpl.id);
    const valid = new Set(fields.map((f) => f.name));
    const names = tpl.fields === 'ALL' ? fieldNamesFor(entityType) : tpl.fields;
    setSelected(new Set(names.filter((n) => valid.has(n))));
  };

  const runJob = () => {
    if (!entity) return;
    const fieldList = Array.from(selected);
    enqueueAnonymizerJob({ entityType, entityId: entity.id, fields: fieldList })
      .then(({ jobId }) => {
        job.start({
          jobId,
          onDone: () => {
            refetchAll();
            toast.success(t('job.successTitle'), t('job.successBody', { count: fieldList.length }));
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
    if (!entity) return;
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
      <ConfirmDialog group={ANON_CONFIRM_GROUP} />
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
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <Link href="/admin/anonymizer/bulk" className="btn btn--outline btn--sm" data-testid="goto-bulk">
          <i className="pi pi-users" />
          {t('bulk.title')}
        </Link>
      </div>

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
              <button className="btn btn--outline btn--sm" data-testid="load-example-btn" onClick={() => void loadExample()}>
                <i className="pi pi-bolt" />
                {t('loadExample')}
              </button>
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
                      activeTpl={activeTpl}
                      onApplyTpl={applyTpl}
                    />
                    <div className="row row--between" style={{ marginTop: 20 }}>
                      <button className="btn btn--outline" data-testid="back-btn" onClick={() => setStep(1)}>
                        <i className="pi pi-arrow-left" />
                        {t('wizard.back')}
                      </button>
                      <button
                        className="btn btn--danger"
                        data-testid="anonymize-btn"
                        disabled={selected.size === 0 || grace.active}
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
    </div>
  );
}
