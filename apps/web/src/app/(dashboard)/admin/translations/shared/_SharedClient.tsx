'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { AIConfigurationError, aiDetectShared, createGroup, deleteGroup } from '@/lib/api/translations';
import { Btn, Icon, KeyPathDisplay } from '../_components/ui';
import { EmptyState } from '../_components/empty-states/EmptyState';
import { ConfirmDialog } from '../_components/modals/ConfirmDialog';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';
import { useAIJobsStore } from '../_hooks/useAIJobsStore';
import { useAIJobsTracker } from '../_hooks/useAIJobsTracker';
import { ReviewCandidatesWizard } from '../_components/shared/ReviewCandidatesWizard';
import { AIJobsProgress } from '../_components/toolbar/AIJobsProgress';
import { useSpotlight } from '../_components/onboarding/SpotlightContext';
import { readVisitCount } from '../_components/onboarding/VisitCounter';

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  keys: Array<{ id: string; keyPath: string; code: string }>;
}

export interface SharedClientProps {
  initialGroups: GroupRow[];
}

export function SharedClient({ initialGroups }: SharedClientProps) {
  const router = useRouter();
  const t = useTranslations('translationManager.shared');
  const toastRef = useTranslationsToast();
  const [groups] = useState(initialGroups);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [hasCandidates, setHasCandidates] = useState(false);
  const [reviewBatchId, setReviewBatchId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<GroupRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const startJob = useAIJobsStore((s) => s.start);
  // Drive the progress bar + onDone callback for the detect-shared job.
  useAIJobsTracker();
  // Spotlight #5 — "Analyze with AI" — only on the second+ visit.
  const analyzeBtnRef = useRef<HTMLButtonElement | null>(null);
  const { requestSpotlight } = useSpotlight();
  useEffect(() => {
    if (readVisitCount() >= 2) requestSpotlight(5, analyzeBtnRef);
  }, [requestSpotlight]);

  const onAnalyzeWithAi = async () => {
    setAnalyzing(true);
    try {
      const res = await aiDetectShared();
      startJob({
        jobId: res.jobId,
        kind: 'detect-shared',
        label: 'Detecting shared candidates',
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        // On completion the tracker calls onDone with whatever batchId the
        // worker reports; fall back to the immediate one if absent.
        onDone: (batchId) => {
          setReviewBatchId(batchId ?? res.batchId);
          setHasCandidates(true);
        },
      });
      toastRef.current?.show({
        severity: 'info',
        summary: t('toast.analysisEnqueued'),
        detail: t('toast.analysisEnqueuedDetail'),
        life: 3500,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: t('toast.aiNotConfigured'),
          detail: t('toast.aiNotConfiguredDetail'),
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: t('toast.analyzeFailed'),
          detail: e instanceof Error ? e.message : t('toast.unknown'),
          life: 4000,
        });
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const onCreate = async () => {
    if (!name) return;
    setBusy(true);
    try {
      await createGroup({ name, description: description || null });
      toastRef.current?.show({ severity: 'success', summary: t('toast.groupCreated'), detail: name, life: 2500 });
      setName('');
      setDescription('');
      setNewGroupOpen(false);
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: t('toast.createFailed'), detail: e instanceof Error ? e.message : t('toast.unknown'), life: 4000 });
    } finally {
      setBusy(false);
    }
  };

  const onConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteGroup(pendingDelete.id);
      toastRef.current?.show({ severity: 'info', summary: t('toast.deleted'), detail: pendingDelete.name, life: 2500 });
      setPendingDelete(null);
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: t('toast.deleteFailed'), detail: e instanceof Error ? e.message : t('toast.unknown'), life: 4000 });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header className="tm-page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>{t('title')}</h2>
          <p style={{ fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>{t('subtitle')}</p>
        </div>
        <div className="tm-action-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AIJobsProgress />
          <Btn
            ref={analyzeBtnRef}
            variant="outline"
            icon="sparkles"
            onClick={() => void onAnalyzeWithAi()}
            loading={analyzing}
            title={t('analyzeHint')}
          >
            {t('analyzeWithAi')}
          </Btn>
          <Btn variant="primary" icon="plus" onClick={() => setNewGroupOpen(true)}>
            {t('newGroup')}
          </Btn>
        </div>
      </header>

      {/* AI analysis result banner (P2-7) */}
      {hasCandidates && reviewBatchId && (
        <div style={{ background: '#faf5ff', border: '1.5px solid #ddd6fe', borderRadius: 9, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <Icon name="sparkles" size={18} color="var(--tm-ai)" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#5b21b6' }}>{t('aiBanner.title')}</div>
            <div style={{ fontSize: 12, color: '#7c3aed', marginTop: 2 }}>{t('aiBanner.subtitle')}</div>
          </div>
          <button
            type="button"
            onClick={() => setHasCandidates(false)}
            aria-label={t('aiBanner.dismiss')}
            style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#a78bfa' }}
          >
            <Icon name="x" size={14} color="currentColor" />
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        <EmptyState
          icon="share2"
          title={t('empty.title')}
          message={t('empty.message')}
          action={
            <Btn variant="outline" icon="sparkles" onClick={() => void onAnalyzeWithAi()} loading={analyzing}>
              {t('analyzeWithAi')}
            </Btn>
          }
        />
      ) : (
        <Accordion multiple>
          {groups.map((g) => (
            <AccordionTab
              key={g.id}
              header={
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                  <span style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--tm-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon name="share2" size={15} color="var(--tm-accent)" />
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', minWidth: 0 }}>
                    <strong style={{ color: 'var(--tm-text)' }}>{g.name}</strong>
                    {g.description && <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{g.description}</span>}
                  </span>
                  <span style={{ marginLeft: 6, padding: '2px 8px', borderRadius: 99, background: 'var(--tm-border)', fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', whiteSpace: 'nowrap' }}>
                    {t('keyCount', { count: g.keys.length })}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDelete(g);
                    }}
                    aria-label={t('aria.deleteGroup', { name: g.name })}
                    style={{ marginLeft: 'auto', border: '1px solid var(--tm-border)', background: '#fff', cursor: 'pointer', color: '#dc2626', padding: 5, borderRadius: 5, flexShrink: 0 }}
                  >
                    <Icon name="trash" size={13} color="currentColor" />
                  </button>
                </span>
              }
            >
              {g.keys.length === 0 ? (
                <div style={{ padding: '24px 8px', textAlign: 'center' }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: '#f0f3fa', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <Icon name="tag" size={20} color="var(--tm-text-3)" />
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--tm-text-2)', marginBottom: 4 }}>{t('emptyGroup.title')}</div>
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('emptyGroup.message')}</div>
                </div>
              ) : (
                <div className="tm-hscroll">
                  {g.keys.map((k) => (
                    <div
                      key={k.id}
                      className="tm-card-row"
                      style={{ padding: '8px 0', borderBottom: '1px solid var(--tm-border-light)' }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <KeyPathDisplay keyPath={k.keyPath} />
                        <span style={{ fontSize: 9, fontWeight: 700, color: '#6d28d9', background: '#f5f3ff', padding: '1px 4px', borderRadius: 3, border: '1px solid #ddd6fe' }}>{t('sharedTag')}</span>
                      </span>
                      <span style={{ fontFamily: 'var(--tm-mono)', fontSize: 11, color: 'var(--tm-text-3)', flexShrink: 0 }}>{k.code}</span>
                    </div>
                  ))}
                </div>
              )}
            </AccordionTab>
          ))}
        </Accordion>
      )}

      <ReviewCandidatesWizard
        batchId={reviewBatchId}
        onClose={() => setReviewBatchId(null)}
        onApplied={() => router.refresh()}
      />

      <Dialog header={t('newGroupDialog.title')} visible={newGroupOpen} onHide={() => setNewGroupOpen(false)} className="tm-root" style={{ width: 480, maxWidth: '95vw' }} modal dismissableMask>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 4 }}>{t('newGroupDialog.name')}</label>
            <InputText value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} maxLength={255} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: 4 }}>{t('newGroupDialog.description')}</label>
            <InputTextarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Btn variant="ghost" onClick={() => setNewGroupOpen(false)}>{t('newGroupDialog.cancel')}</Btn>
            <Btn variant="primary" onClick={() => void onCreate()} loading={busy} disabled={!name}>{t('newGroupDialog.create')}</Btn>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('deleteDialog.title')}
        body={pendingDelete ? t('deleteDialog.body', { name: pendingDelete.name }) : ''}
        confirmLabel={t('deleteDialog.confirm')}
        cancelLabel={t('deleteDialog.cancel')}
        variant="danger"
        busy={deleting}
        onConfirm={() => void onConfirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
