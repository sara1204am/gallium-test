'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { AIConfigurationError, aiDetectShared, createGroup, deleteGroup } from '@/lib/api/translations';
import { Btn, Icon, KeyPathDisplay } from '../_components/ui';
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
  const toastRef = useTranslationsToast();
  const [groups] = useState(initialGroups);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [reviewBatchId, setReviewBatchId] = useState<string | null>(null);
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
        onDone: (batchId) => setReviewBatchId(batchId ?? res.batchId),
      });
      toastRef.current?.show({
        severity: 'info',
        summary: 'AI analysis enqueued',
        detail: 'You will see a review wizard when the job finishes.',
        life: 3500,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set ANTHROPIC_API_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Analyze failed',
          detail: e instanceof Error ? e.message : 'Unknown',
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
      toastRef.current?.show({ severity: 'success', summary: 'Group created', detail: name, life: 2500 });
      setName('');
      setDescription('');
      setNewGroupOpen(false);
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Create failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async (g: GroupRow) => {
    if (!window.confirm(`Delete group "${g.name}"? Member keys will be detached but kept.`)) return;
    try {
      await deleteGroup(g.id);
      toastRef.current?.show({ severity: 'info', summary: 'Deleted', detail: g.name, life: 2500 });
      router.refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Delete failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>Shared groups</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AIJobsProgress />
          <Btn
            ref={analyzeBtnRef}
            variant="outline"
            icon="sparkles"
            onClick={() => void onAnalyzeWithAi()}
            loading={analyzing}
            title="Detect shared-translation candidates via AI"
          >
            Analyze with AI
          </Btn>
          <Btn variant="primary" icon="plus" onClick={() => setNewGroupOpen(true)}>
            New group
          </Btn>
        </div>
      </div>

      {groups.length === 0 && (
        <div style={{ background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 8, padding: 40, textAlign: 'center', color: 'var(--tm-text-3)' }}>
          No shared groups yet.
        </div>
      )}

      <Accordion multiple>
        {groups.map((g) => (
          <AccordionTab
            key={g.id}
            header={
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span>
                  <strong>{g.name}</strong>
                  <span style={{ color: 'var(--tm-text-3)', fontSize: 12, marginLeft: 8 }}>{g.keys.length} keys</span>
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDelete(g);
                  }}
                  style={{
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    color: '#dc2626',
                    padding: '4px 8px',
                    fontSize: 12,
                    fontFamily: 'var(--tm-font)',
                  }}
                >
                  <Icon name="trash" size={13} color="currentColor" />
                </button>
              </span>
            }
          >
            {g.description && <p style={{ fontSize: 13, color: 'var(--tm-text-2)', marginBottom: 10 }}>{g.description}</p>}
            {g.keys.length === 0 && (
              <div style={{ color: 'var(--tm-text-3)', fontSize: 12 }}>
                No keys assigned. Assign via the edit panel — toggle "Shared translation".
              </div>
            )}
            {g.keys.map((k) => (
              <div
                key={k.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '6px 0',
                  borderBottom: '1px solid var(--tm-border-light)',
                }}
              >
                <KeyPathDisplay keyPath={k.keyPath} />
                <span style={{ marginLeft: 'auto', fontFamily: 'var(--tm-mono)', fontSize: 11, color: 'var(--tm-text-3)' }}>{k.code}</span>
              </div>
            ))}
          </AccordionTab>
        ))}
      </Accordion>

      <ReviewCandidatesWizard
        batchId={reviewBatchId}
        onClose={() => setReviewBatchId(null)}
        onApplied={() => router.refresh()}
      />

      <Dialog header="New shared group" visible={newGroupOpen} onHide={() => setNewGroupOpen(false)} style={{ width: 480 }} modal dismissableMask>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>Name</label>
            <InputText value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} maxLength={255} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>Description (optional)</label>
            <InputTextarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Btn variant="ghost" onClick={() => setNewGroupOpen(false)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => void onCreate()} loading={busy} disabled={!name}>Create</Btn>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
