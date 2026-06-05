'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

interface StageEvent {
  stage: 'extract' | 'generate' | 'apply' | 'pr';
  status: 'started' | 'progress' | 'ok' | 'failed';
  ts: number;
  message?: string;
  data?: unknown;
}

interface RunOutcome {
  runId: string;
  pr?: { url: string | null; branch: string | null; mode: 'gh' | 'manifest' } | null;
  errors?: string[];
}

const STAGE_ORDER: StageEvent['stage'][] = ['extract', 'generate', 'apply', 'pr'];

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

// Minimal SSE consumer over fetch. EventSource doesn't support POST, so we
// stream the response body and split on the SSE framing manually.
async function consumeSse(
  brief: string,
  onEvent: (eventName: string, data: unknown) => void,
): Promise<void> {
  const res = await fetch('/api/admin/forge/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
    body: JSON.stringify({ briefText: brief }),
    credentials: 'include',
  });
  if (!res.ok || !res.body) {
    onEvent('error', { status: res.status });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    // SSE frames are separated by `\n\n`.
    let split = buf.indexOf('\n\n');
    while (split !== -1) {
      const frame = buf.slice(0, split);
      buf = buf.slice(split + 2);
      const lines = frame.split('\n');
      let name = 'message';
      let dataLine = '';
      for (const line of lines) {
        if (line.startsWith('event:')) name = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine = line.slice(5).trim();
      }
      if (dataLine) {
        try {
          onEvent(name, JSON.parse(dataLine));
        } catch {
          onEvent(name, dataLine);
        }
      }
      split = buf.indexOf('\n\n');
    }
  }
}

export function ForgeClient() {
  const t = useTranslations('adminPages');
  const [brief, setBrief] = useState('');
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [outcome, setOutcome] = useState<RunOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function run() {
    setBusy(true);
    setEvents([]);
    setOutcome(null);
    try {
      await consumeSse(brief, (name, data) => {
        if (name === 'stage') {
          setEvents((prev) => [...prev, data as StageEvent]);
        } else if (name === 'done') {
          setOutcome(data as RunOutcome);
        }
      });
    } finally {
      setBusy(false);
    }
  }

  function loadSample() {
    const sample = [
      'Add a "Volunteer" feature so we can track people who help our beneficiaries.',
      '',
      'For each volunteer we need:',
      '- First name (required)',
      '- Last name (required)',
      '- Email (optional, but if present must be valid)',
      '- Phone',
      '- Status: active, on_leave, retired',
      '- Hours per week (a number)',
      '- Date they joined',
      '- A long-text "notes" field for the coordinator',
    ].join('\n');
    setBrief(sample);
    inputRef.current?.focus();
  }

  return (
    <div style={styles.grid}>
      <section style={styles.col}>
        <h2 style={styles.h2}>{t('forge.brief')}</h2>
        <textarea
          ref={inputRef}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder={t('forge.briefPlaceholder')}
          style={styles.textarea}
        />
        <div style={styles.actions}>
          <button type="button" onClick={loadSample} style={styles.secondary}>
            {t('forge.sampleBrief')}
          </button>
          <button
            type="button"
            onClick={run}
            disabled={busy || brief.trim().length < 30}
            style={styles.primary}
          >
            {busy ? t('forge.running') : t('forge.runForge')}
          </button>
        </div>
      </section>
      <section style={styles.col}>
        <h2 style={styles.h2}>{t('forge.timeline')}</h2>
        <ol style={styles.timeline}>
          {STAGE_ORDER.map((stage) => {
            const stageEvents = events.filter((e) => e.stage === stage);
            const last = stageEvents[stageEvents.length - 1];
            const status = last?.status ?? 'pending';
            return (
              <li key={stage} style={styles.stage}>
                <div style={styles.stageHead}>
                  <span style={styles.stageName}>{stage}</span>
                  <span style={statusStyle(status)}>{status}</span>
                </div>
                {stageEvents.map((e, i) => (
                  <div key={i} style={styles.stageMsg}>
                    {e.message ?? t('forge.noMessage')}
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
        {outcome && (
          <div style={styles.outcome}>
            <strong>{t('forge.outcome')}</strong>
            {outcome.pr?.url ? (
              <div>
                {t('forge.draftPr')}{' '}
                <a href={outcome.pr.url} target="_blank" rel="noopener noreferrer">
                  {outcome.pr.url}
                </a>{' '}
                ({outcome.pr.branch})
              </div>
            ) : outcome.pr?.branch ? (
              <div>
                {t('forge.manifestWritten', { branch: outcome.pr.branch, mode: outcome.pr.mode })}
              </div>
            ) : null}
            {outcome.errors && outcome.errors.length > 0 && (
              <ul style={styles.errorList}>
                {outcome.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function statusStyle(status: string): React.CSSProperties {
  const base = {
    fontSize: 12,
    padding: '2px 8px',
    borderRadius: 99,
    fontWeight: 500,
  };
  if (status === 'ok') return { ...base, background: '#ecfdf5', color: '#065f46' };
  if (status === 'failed') return { ...base, background: '#fef2f2', color: '#991b1b' };
  if (status === 'started' || status === 'progress') return { ...base, background: '#eff6ff', color: '#1e3a8a' };
  return { ...base, background: '#f3f4f6', color: '#374151' };
}

const styles: Record<string, React.CSSProperties> = {
  grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 },
  col: { display: 'flex', flexDirection: 'column', gap: 12 },
  h2: { fontSize: 16, fontWeight: 600, margin: 0 },
  textarea: {
    minHeight: 240,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '10px 12px',
    fontFamily: 'ui-monospace, monospace',
    fontSize: 13,
    resize: 'vertical',
  },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end' },
  primary: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
  },
  secondary: {
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
  },
  timeline: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  stage: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 12,
  },
  stageHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  stageName: { fontWeight: 600, fontSize: 13, textTransform: 'capitalize' },
  stageMsg: { fontSize: 12, color: 'var(--color-muted)' },
  outcome: {
    marginTop: 12,
    background: '#ecfdf5',
    border: '1px solid #a7f3d0',
    borderRadius: 'var(--radius)',
    padding: 12,
    fontSize: 13,
  },
  errorList: { color: 'var(--color-danger)', fontSize: 13 },
};
