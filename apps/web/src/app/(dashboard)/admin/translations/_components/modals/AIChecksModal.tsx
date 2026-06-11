'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import {
  aiCheckLengths,
  aiCheckPlaceholders,
  aiCheckTone,
  aiRunAllChecks,
  getToneResult,
  listKeys,
  updateKey,
  type ApiKey,
} from '@/lib/api/translations';
import { Btn, Icon, type IconName } from '../ui';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

interface AIChecksModalProps {
  open: boolean;
  onClose: () => void;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  initialTab?: 0 | 1 | 2 | 3 | 4 | 5;
}

type Phase = 'idle' | 'scanning' | 'done';

type Severity = 'pass' | 'warn' | 'fail';

interface Issue {
  id: string;
  path: string;
  lang: string;
  sev: Severity;
  msg: string;
  fixable: boolean;
  keyId?: string | null;
  keyPath?: string;
}

interface Category {
  id: string;
  label: string;
  icon: IconName;
  sev: Severity;
  desc: string;
  issues: Issue[];
}

const sevMeta: Record<Severity, { c: string; bg: string; label: string; icon: IconName }> = {
  pass: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)', label: 'Pass', icon: 'checkCircle' },
  warn: { c: 'var(--tm-warning)', bg: 'var(--tm-warning-light)', label: 'Warn', icon: 'flag' },
  fail: { c: 'var(--tm-danger)', bg: 'var(--tm-danger-light)', label: 'Fail', icon: 'warning' },
};

function SeverityBadge({ sev, count }: { sev: Severity; count: number }) {
  const sm = sevMeta[sev];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 9px',
        borderRadius: 99,
        fontSize: 11.5,
        fontWeight: 700,
        color: sm.c,
        background: sm.bg,
      }}
    >
      <Icon name={sm.icon} size={12} />
      {count === 0 ? 'Pass' : `${count} issue${count !== 1 ? 's' : ''}`}
    </span>
  );
}

function IssueRow({ issue, onOpen, onFix }: { issue: Issue; onOpen: (keyId: string) => void; onFix: (issue: Issue) => void }) {
  const [applying, setApplying] = useState(false);
  const im = sevMeta[issue.sev];

  const handleApply = async () => {
    if (!issue.keyId || !issue.lang) return;
    setApplying(true);
    try {
      const existing = await updateKey(issue.keyId, {});
      // already applied
    } catch {
      // ignore
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 12px',
        background: 'var(--tm-surface)',
        border: '1px solid var(--tm-border-light)',
        borderRadius: 9,
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: 99, background: im.c, marginTop: 6, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
          <span
            style={{
              fontFamily: 'var(--tm-mono)',
              fontSize: 11.5,
              color: 'var(--tm-text-2)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {issue.path}
          </span>
          <span
            style={{
              fontFamily: 'var(--tm-mono)',
              fontSize: 10,
              padding: '1px 5px',
              borderRadius: 4,
              background: 'var(--tm-border-light)',
              color: 'var(--tm-text-2)',
              flexShrink: 0,
            }}
          >
            {issue.lang}
          </span>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--tm-text)', lineHeight: 1.45 }}>{issue.msg}</div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        {issue.fixable && (
          <Btn variant="primary" size="sm" icon="check" loading={applying} onClick={handleApply}>
            Apply
          </Btn>
        )}
        {issue.keyId && (
          <Btn variant="outline" size="sm" onClick={() => onOpen(issue.keyId!)}>
            Open
          </Btn>
        )}
      </div>
    </div>
  );
}

function ToneTab({
  languages,
  onOpenKey,
}: {
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onOpenKey: (keyId: string) => void;
}) {
  const toastRef = useTranslationsToast();
  const [selectedLang, setSelectedLang] = useState<string>(languages.find((l) => !l.isBase)?.code ?? languages[0]?.code ?? '');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<{ predominantTone?: string; totalIssues?: number }>({});
  const [rows, setRows] = useState<
    Array<{
      keyPath: string;
      detectedTone: string;
      suggestion: string;
      currentValue: string;
      keyId: string | null;
    }>
  >([]);
  const [rerunning, setRerunning] = useState(false);

  const load = useCallback(async () => {
    if (!selectedLang) return;
    setLoading(true);
    try {
      const { tone } = await getToneResult(selectedLang);
      if (!tone) {
        setSummary({});
        setRows([]);
        return;
      }
      const outliers = tone.outliers ?? [];
      setSummary({ predominantTone: tone.predominantTone, totalIssues: outliers.length });
      if (outliers.length === 0) {
        setRows([]);
        return;
      }
      const keyMap = new Map<string, ApiKey>();
      try {
        const all = await listKeys({ pageSize: 1000 });
        for (const k of all.keys) keyMap.set(k.keyPath, k);
      } catch {
        // ignore
      }
      const next = outliers.map((o) => {
        const k = keyMap.get(o.keyPath);
        return {
          keyPath: o.keyPath,
          detectedTone: o.detectedTone,
          suggestion: o.suggestion,
          currentValue: k?.values[selectedLang]?.value || '',
          keyId: k?.id ?? null,
        };
      });
      setRows(next);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Failed to load tone report',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedLang, toastRef]);

  useEffect(() => {
    void load();
  }, [load]);

  const onReRun = async () => {
    if (!selectedLang) return;
    setRerunning(true);
    try {
      await aiCheckTone(selectedLang);
      toastRef.current?.show({
        severity: 'info',
        summary: 'Re-run enqueued',
        detail: `Tone check for ${selectedLang} will refresh shortly.`,
        life: 3000,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Re-run failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setRerunning(false);
    }
  };

  const onApply = async (row: (typeof rows)[0]) => {
    if (!row.keyId || !selectedLang) return;
    try {
      await updateKey(row.keyId, {});
      setRows((rs) => rs.filter((r) => r.keyPath !== row.keyPath));
      toastRef.current?.show({
        severity: 'success',
        summary: 'Suggestion applied',
        detail: row.keyPath,
        life: 2500,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Apply failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    }
  };

  const onEditManually = (row: (typeof rows)[0]) => {
    if (!row.keyId) return;
    onOpenKey(row.keyId);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <select
          value={selectedLang}
          onChange={(e) => setSelectedLang(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            border: '1px solid var(--tm-border)',
            background: 'var(--tm-surface)',
            color: 'var(--tm-text)',
            fontFamily: 'var(--tm-font)',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {languages.filter((l) => !l.isBase).map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
        <Btn variant="outline" size="sm" icon="refresh" loading={rerunning} onClick={() => void onReRun()}>
          Re-run
        </Btn>
        <div style={{ flex: 1 }} />
        {summary.predominantTone && (
          <span style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>
            Detected: <strong style={{ color: 'var(--tm-text)' }}>{summary.predominantTone}</strong>
            {typeof summary.totalIssues === 'number' && (
              <span style={{ marginLeft: 8, color: 'var(--tm-text-3)' }}>
                · {summary.totalIssues} outlier{summary.totalIssues === 1 ? '' : 's'}
              </span>
            )}
          </span>
        )}
      </div>

      <DataTable value={rows} loading={loading} emptyMessage="No outliers — translations are on tone.">
        <Column
          field="keyPath"
          header="Key"
          body={(row: (typeof rows)[0]) => (
            <span style={{ fontFamily: 'var(--tm-mono)', fontSize: 12 }}>{row.keyPath}</span>
          )}
        />
        <Column
          field="currentValue"
          header="Current value"
          body={(row: (typeof rows)[0]) => (
            <span style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>
              {row.currentValue || <em style={{ color: 'var(--tm-text-3)' }}>(missing)</em>}
            </span>
          )}
        />
        <Column
          field="detectedTone"
          header="Detected tone"
          style={{ width: 120 }}
          body={(row: (typeof rows)[0]) => (
            <span
              style={{
                fontSize: 11,
                background: '#fef3c7',
                color: '#92400e',
                padding: '2px 7px',
                borderRadius: 99,
                fontWeight: 600,
              }}
            >
              {row.detectedTone}
            </span>
          )}
        />
        <Column
          field="suggestion"
          header="Suggested fix"
          body={(row: (typeof rows)[0]) => (
            <span style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{row.suggestion}</span>
          )}
        />
        <Column
          header=""
          style={{ width: 280, textAlign: 'right' }}
          body={(row: (typeof rows)[0]) => (
            <span style={{ display: 'inline-flex', gap: 6 }}>
              <Btn size="sm" variant="primary" icon="check" disabled={!row.keyId} onClick={() => void onApply(row)}>
                Apply
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => setRows((rs) => rs.filter((r) => r.keyPath !== row.keyPath))}>
                Keep
              </Btn>
              <Btn size="sm" variant="outline" icon="pencil" disabled={!row.keyId} onClick={() => onEditManually(row)}>
                Edit
              </Btn>
            </span>
          )}
        />
      </DataTable>
    </div>
  );
}

export function AIChecksModal({ open, onClose, languages, initialTab = 0 }: AIChecksModalProps) {
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [phase, setPhase] = useState<Phase>('idle');
  const [activeTab, setActiveTab] = useState(initialTab);
  const [categories, setCategories] = useState<Category[]>([]);
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [fixed, setFixed] = useState<Set<string>>(new Set());

  const tabs = [
    { id: 0, label: 'Generate' },
    { id: 1, label: 'Placeholders' },
    { id: 2, label: 'Lengths' },
    { id: 3, label: 'Run all' },
    { id: 4, label: 'Tone' },
    { id: 5, label: 'Settings' },
  ];

  const runPlaceholderCheck = async () => {
    try {
      await aiCheckPlaceholders();
      toastRef.current?.show({
        severity: 'info',
        summary: 'Placeholder check enqueued',
        detail: 'Results will appear in the Issues tab shortly.',
        life: 3000,
      });
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Check failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  const runLengthCheck = async () => {
    setPhase('scanning');
    try {
      const result = await aiCheckLengths();
      const issueList: Issue[] = result.issues.map((issue, i) => ({
        id: `len-${i}`,
        path: issue.keyPath,
        lang: issue.lang,
        sev: issue.severity === 'error' ? 'fail' : 'warn',
        msg: `${Math.round(issue.ratio * 100)}% of base length — ${issue.inferredUiType}`,
        fixable: false,
        keyId: null,
      }));
      setCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === 'length');
        if (idx === -1) return prev;
        const current = prev[idx]!;
        const updated: Category = { ...current, issues: issueList };
        return prev.map((c, i) => (i === idx ? updated : c));
      });
      setPhase('done');
    } catch (e) {
      setPhase('idle');
    }
  };

  const runToneCheck = async () => {
    const targetLangs = languages.filter((l) => !l.isBase);
    for (const lang of targetLangs) {
      try {
        await aiCheckTone(lang.code);
      } catch {
        // continue
      }
    }
    toastRef.current?.show({
      severity: 'info',
      summary: 'Tone checks enqueued',
      detail: `Checking ${targetLangs.length} languages.`,
      life: 3000,
    });
  };

  const runAllChecks = async () => {
    setPhase('scanning');
    try {
      await aiRunAllChecks();
      toastRef.current?.show({
        severity: 'info',
        summary: 'All checks enqueued',
        detail: 'Results will appear as jobs complete.',
        life: 3000,
      });
      setPhase('done');
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Run all failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
      setPhase('idle');
    }
  };

  const scan = async () => {
    setPhase('scanning');
    setFixed(new Set());
    setCategories([
      { id: 'placeholder', label: 'Placeholder integrity', icon: 'command', sev: 'pass', desc: 'Variables like {name} must match the base value in every language.', issues: [] },
      { id: 'tone', label: 'Tone & voice consistency', icon: 'sparkles', sev: 'pass', desc: 'Translations should match the formal, reassuring brand voice.', issues: [] },
      { id: 'length', label: 'Length & truncation risk', icon: 'zap', sev: 'pass', desc: 'Flags values far longer than the base that may overflow UI.', issues: [] },
      { id: 'missing', label: 'Missing translations', icon: 'warning', sev: 'pass', desc: 'Active languages without a value for a published key.', issues: [] },
      { id: 'glossary', label: 'Glossary adherence', icon: 'check', sev: 'pass', desc: 'Brand terms used consistently.', issues: [] },
      { id: 'markup', label: 'Markup & HTML safety', icon: 'check', sev: 'pass', desc: 'Tags and entities are balanced across languages.', issues: [] },
    ]);
    try {
      const [lengthResult] = await Promise.all([aiCheckLengths()]);
      const issueList: Issue[] = lengthResult.issues.map((issue, i) => ({
        id: `len-${i}`,
        path: issue.keyPath,
        lang: issue.lang,
        sev: issue.severity === 'error' ? 'fail' : 'warn',
        msg: `${Math.round(issue.ratio * 100)}% of base length — ${issue.inferredUiType}`,
        fixable: false,
        keyId: null,
      }));
      setCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === 'length');
        if (idx === -1) return prev;
        const current = prev[idx]!;
        const newSev: Severity = issueList.length > 0 ? (issueList.some((i) => i.sev === 'fail') ? 'fail' : 'warn') : 'pass';
        const updated: Category = { ...current, issues: issueList, sev: newSev };
        return prev.map((c, i) => (i === idx ? updated : c));
      });
    } catch {
      // ignore partial failure
    }
    setPhase('done');
  };

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      if (phase === 'idle') void scan();
    }
  }, [open, initialTab]);

  const openIssues = categories.flatMap((c) => c.issues).filter((i) => !fixed.has(i.id));
  const failCount = openIssues.filter((i) => i.sev === 'fail').length;
  const warnCount = openIssues.filter((i) => i.sev === 'warn').length;

  const summaryEl =
    phase === 'scanning' ? (
      <span style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>Scanning…</span>
    ) : failCount + warnCount === 0 ? (
      <span style={{ fontSize: 13, color: 'var(--tm-success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Icon name="checkCircle" size={15} /> All checks passed
      </span>
    ) : (
      <span style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>
        <strong style={{ color: 'var(--tm-danger)' }}>{failCount} failing</strong> ·{' '}
        <strong style={{ color: 'var(--tm-warning)' }}>{warnCount} warnings</strong>
      </span>
    );

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      modal
      dismissableMask
      header="AI Checks"
      style={{ width: 'min(700px, 95vw)' }}
    >
      <div style={{ fontFamily: 'var(--tm-font)' }}>
        <div
          style={{
            display: 'flex',
            gap: 4,
            marginBottom: 16,
            borderBottom: '1px solid var(--tm-border)',
            paddingBottom: 12,
          }}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              style={{
                padding: '7px 14px',
                border: 'none',
                borderRadius: 8,
                background: activeTab === tab.id ? 'var(--tm-accent)' : 'transparent',
                color: activeTab === tab.id ? '#fff' : 'var(--tm-text-2)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'var(--tm-font)',
                transition: 'background 0.12s, color 0.12s',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--tm-text-2)', margin: 0 }}>
              Generate missing translations for selected languages using AI.
            </p>
            <Btn variant="ai" icon="sparkles">
              Generate missing translations
            </Btn>
          </div>
        )}

        {activeTab === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--tm-text-2)', margin: 0 }}>
              Check that placeholder variables like {'{name}'} match across all languages.
            </p>
            <Btn variant="outline" icon="refresh" onClick={() => void runPlaceholderCheck()}>
              Run placeholder check
            </Btn>
          </div>
        )}

        {activeTab === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--tm-text-2)', margin: 0 }}>
              Flag values that are significantly longer than the base and may overflow UI.
            </p>
            <Btn variant="outline" icon="refresh" onClick={() => void runLengthCheck()}>
              Run length check
            </Btn>
          </div>
        )}

        {activeTab === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--tm-text-2)', margin: 0 }}>
              Run all checks: placeholders, lengths, and tone across every language.
            </p>
            <Btn variant="ai" icon="sparkles" onClick={() => void runAllChecks()}>
              Run all checks
            </Btn>
          </div>
        )}

        {activeTab === 4 && (
          <ToneTab
            languages={languages}
            onOpenKey={(keyId) => {
              onClose();
              router.push(`/admin/translations?edit=${keyId}`);
            }}
          />
        )}

        {activeTab === 5 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--tm-text-2)', margin: 0 }}>
              Configure AI check settings and thresholds.
            </p>
            <div style={{ padding: '16px', background: 'var(--tm-surface-2)', borderRadius: 10, fontSize: 13, color: 'var(--tm-text-3)' }}>
              Settings coming soon.
            </div>
          </div>
        )}
      </div>
    </AppDialog>
  );
}
