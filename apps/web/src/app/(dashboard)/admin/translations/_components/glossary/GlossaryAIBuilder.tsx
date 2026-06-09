'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Btn, Icon } from '../ui';
import {
  AIConfigurationError,
  aiBuildGlossary,
  aiGetJob,
  applyGlossaryBuildBatch,
  getGlossaryBuildBatch,
  type GlossaryBuildCandidate,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

export interface GlossaryAIBuilderProps {
  open: boolean;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onClose: () => void;
  onApplied: () => void;
}

type Phase = 'idle' | 'running' | 'review' | 'applying';

export function GlossaryAIBuilder({ open, languages, onClose, onApplied }: GlossaryAIBuilderProps) {
  const toastRef = useTranslationsToast();
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<GlossaryBuildCandidate[] | null>(null);
  const [selection, setSelection] = useState<GlossaryBuildCandidate[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = useCallback(() => {
    setPhase('idle');
    setProgress(0);
    setBatchId(null);
    setCandidates(null);
    setSelection([]);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const startBuild = async () => {
    setPhase('running');
    setProgress(2);
    try {
      const res = await aiBuildGlossary();
      setBatchId(res.batchId);
      const jobId = res.jobId;
      pollRef.current = setInterval(async () => {
        try {
          const status = await aiGetJob(jobId);
          setProgress(Math.max(2, status.progress));
          if (status.state === 'completed') {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            const batch = await getGlossaryBuildBatch(res.batchId);
            setCandidates(batch.candidates);
            setSelection(batch.candidates);
            setPhase('review');
          } else if (status.state === 'failed') {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            toastRef.current?.show({
              severity: 'error',
              summary: 'Glossary build failed',
              detail: status.failedReason ?? 'Unknown',
              life: 4500,
            });
            reset();
          }
        } catch {
          // Transient — keep polling.
        }
      }, 1500);
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set AI_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Enqueue failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4500,
        });
      }
      reset();
    }
  };

  const applyApproved = async () => {
    if (!batchId || selection.length === 0) return;
    setPhase('applying');
    try {
      const res = await applyGlossaryBuildBatch(
        batchId,
        selection.map((c) => c.id),
      );
      toastRef.current?.show({
        severity: 'success',
        summary: 'Glossary updated',
        detail: `${res.applied} added · ${res.skipped} skipped`,
        life: 3500,
      });
      onApplied();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Apply failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4500,
      });
      setPhase('review');
    }
  };

  return (
    <AppDialog
      header="Build glossary with AI"
      visible={open}
      onHide={onClose}
      style={{ width: 'min(900px, 96vw)', height: 'min(640px, 90vh)' }}
      modal
      dismissableMask={phase !== 'running' && phase !== 'applying'}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {phase === 'idle' && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              textAlign: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 12,
                background: 'var(--tm-ai-light)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="sparkles" size={26} color="var(--tm-ai)" />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
              Extract candidate terms from your corpus
            </div>
            <div style={{ fontSize: 13, color: 'var(--tm-text-3)', maxWidth: 540 }}>
              The AI scans existing translations and proposes 8–20 product-specific terms with their
              suggested canonical translations. You review and approve them before they enter the glossary.
            </div>
            <Btn variant="primary" icon="sparkles" onClick={() => void startBuild()}>
              Start AI builder
            </Btn>
          </div>
        )}
        {phase === 'running' && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              gap: 16,
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 12,
                background: 'var(--tm-ai-light)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                style={{
                  width: 24,
                  height: 24,
                  border: '3px solid var(--tm-ai)',
                  borderTopColor: 'transparent',
                  borderRadius: '50%',
                  animation: 'spin 0.7s linear infinite',
                }}
              />
            </div>
            <div style={{ fontSize: 14, color: 'var(--tm-text-2)' }}>
              Scanning corpus and extracting candidate terms…
            </div>
            <div style={{ width: 340, height: 6, background: 'var(--tm-border-light)', borderRadius: 99 }}>
              <div
                style={{
                  width: `${Math.min(100, progress)}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: 'var(--tm-ai)',
                  transition: 'width 0.3s',
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{progress}%</div>
          </div>
        )}
        {phase === 'review' && candidates && (
          <>
            <div style={{ fontSize: 13, color: 'var(--tm-text-2)', padding: '4px 0 12px' }}>
              {candidates.length} candidate term{candidates.length === 1 ? '' : 's'} extracted. Select
              the ones to add to the glossary.
            </div>
            <div style={{ flex: 1, minHeight: 0, border: '1px solid var(--tm-border)', borderRadius: 8 }}>
              <DataTable
                value={candidates}
                selection={selection}
                onSelectionChange={(e) => setSelection(e.value as GlossaryBuildCandidate[])}
                selectionMode="checkbox"
                dataKey="id"
                size="small"
                scrollable
                scrollHeight="flex"
              >
                <Column selectionMode="multiple" headerStyle={{ width: 40 }} />
                <Column
                  field="term"
                  header="Term"
                  style={{ minWidth: 140 }}
                  body={(c: GlossaryBuildCandidate) => (
                    <div style={{ fontWeight: 600, fontFamily: 'var(--tm-mono)' }}>{c.term}</div>
                  )}
                />
                <Column
                  field="description"
                  header="Description"
                  style={{ minWidth: 220 }}
                  body={(c: GlossaryBuildCandidate) => (
                    <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{c.description || '—'}</div>
                  )}
                />
                <Column
                  header="Suggested translations"
                  style={{ minWidth: 240 }}
                  body={(c: GlossaryBuildCandidate) => (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {languages.map((l) => {
                        const v = c.translations[l.code];
                        if (!v) return null;
                        return (
                          <span
                            key={l.code}
                            style={{
                              fontSize: 11,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: '#f0f3fa',
                              fontFamily: 'var(--tm-mono)',
                            }}
                          >
                            {l.code}: {v}
                          </span>
                        );
                      })}
                    </div>
                  )}
                />
                <Column
                  header="Occurrences"
                  style={{ minWidth: 160 }}
                  body={(c: GlossaryBuildCandidate) => (
                    <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                      {c.occurrences.slice(0, 3).join(', ')}
                      {c.occurrences.length > 3 && ` (+${c.occurrences.length - 3})`}
                    </div>
                  )}
                />
              </DataTable>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 14 }}>
              <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
                {selection.length} of {candidates.length} selected
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn variant="ghost" onClick={onClose}>
                  Cancel
                </Btn>
                <Btn
                  variant="primary"
                  icon="check"
                  onClick={() => void applyApproved()}
                  disabled={selection.length === 0}
                >
                  Add {selection.length} entr{selection.length === 1 ? 'y' : 'ies'}
                </Btn>
              </div>
            </div>
          </>
        )}
      </div>
    </AppDialog>
  );
}
