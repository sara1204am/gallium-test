'use client';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { parseEnvelope, type CanvasElement, type CanvasState, type Datasource } from '@ga10/shared';
import type { AiChange, AiImpact } from '@/lib/reports/ai-impact';
import { diffCanvasElementIds } from '@/lib/reports/canvas-diff';
import { useDocumentImport, type ApplyMode } from './copilot/useDocumentImport';
import { DocumentImportReviewPanel } from './copilot/DocumentImportReviewPanel';
import { ImportErrorBanner } from './copilot/ImportErrorBanner';
import { AiProposalSummary, EL_KEY, LEVEL_COLOR, type ProposalData } from './copilot/AiActionProposal';
import { LivePreviewPanel } from './preview/LivePreviewPanel';

interface Props {
  canvasState: CanvasState;
  /** Template id — used to render the staged-JSON live preview. */
  templateId: string;
  onApply: (canvas: CanvasState) => void;
  visible: boolean;
  onClose: () => void;
  /** True while the canvas is in "pick an element" mode (requested from here). */
  pickingElement?: boolean;
  /** Ask the workspace to enter canvas pick mode (dim the sheet, click to select). */
  onRequestPick?: () => void;
  /** Load a validated canvas + datasources (used by the JSON import flow). */
  onImportCanvas?: (canvasState: CanvasState, datasources: Datasource[]) => void;
  /** Live datasources — render the edit-proposal preview with real bindings. */
  datasources?: Datasource[];
}

interface CopilotResponse {
  canvasState: CanvasState;
  applied: number;
  skipped: Array<{ op: string; id?: string; reason: string }>;
  changes: AiChange[];
  impact: AiImpact;
}

type Mode = 'edit' | 'import';
type Scope = 'page' | 'element';
type HistoryStatus = 'applied' | 'none' | 'error';
interface SessionEntry { command: string; status: HistoryStatus; summary: string }

// Quick-action chips that fill the prompt — give the free-text box guidance per
// scope/element type (the i18n value is the full instruction sent to the AI).
const PAGE_CHIPS = ['chipPageImprove', 'chipPageSpace', 'chipPageFormal', 'chipPageReorganize'];
const ELEMENT_CHIPS: Record<string, string[]> = {
  text: ['chipTextBigger', 'chipTextBold', 'chipTextCenter', 'chipTextColor'],
  table: ['chipTableTotals', 'chipTableGroup', 'chipTableHighlight'],
  chart: ['chipChartBar', 'chipChartLine', 'chipChartColor'],
};
const GENERIC_CHIPS = ['chipGenBigger', 'chipGenMove'];

const RECENTS_KEY = 'ga10:reports:copilot:history';
const RECENTS_MAX = 6;
function loadRecents(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENTS_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}
function saveRecent(cmd: string): string[] {
  const next = [cmd, ...loadRecents().filter((c) => c !== cmd)].slice(0, RECENTS_MAX);
  try { window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch { /* best effort */ }
  return next;
}

// Side "AI assistant": an explicit MODE (edit vs import) and, for edits, an explicit
// SCOPE (whole template vs the selected element), so the user always knows what the
// AI will touch. Import is flagged as a global change; its prompt box is replaced by
// a dropzone. Consolidates proposal preview, errors and a session action history.
export function AiAssistantDrawer({ canvasState, templateId, onApply, visible, onClose, pickingElement = false, onRequestPick, onImportCanvas, datasources = [] }: Props) {
  const t = useTranslations('reports.copilot');
  const tp = useTranslations('reports.copilot.proposal');
  const locale = useLocale();

  const [mode, setMode] = useState<Mode>('edit');
  const [importKind, setImportKind] = useState<'doc' | 'json'>('doc');
  const [scope, setScope] = useState<Scope>('page');
  const [command, setCommand] = useState('');
  const [importInstruction, setImportInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'none' | 'error'; text: string } | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const [session, setSession] = useState<SessionEntry[]>([]);
  const [proposal, setProposal] = useState<(ProposalData & { canvasState: CanvasState }) | null>(null);
  // Edit-proposal visual preview: which side to show, and the element-id diff that
  // drives the highlight (added/modified in "after", removed/modified in "before").
  const [previewSide, setPreviewSide] = useState<'before' | 'after'>('after');
  const proposalDiff = useMemo(
    () => (proposal ? diffCanvasElementIds(canvasState, proposal.canvasState) : null),
    [proposal, canvasState],
  );
  // Imported-JSON staging: held here (NOT applied to the canvas) so the user can
  // preview it and refine it with the AI before committing.
  const [staged, setStaged] = useState<{ canvasState: CanvasState; datasources: Datasource[] } | null>(null);
  const [stagedCmd, setStagedCmd] = useState('');
  const [stagedLoading, setStagedLoading] = useState(false);
  const [stagedFeedback, setStagedFeedback] = useState<{ kind: 'ok' | 'none' | 'error'; text: string } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setRecents(loadRecents()); }, []);
  // Always open a fresh proposal on the "after" (result) view.
  useEffect(() => { if (proposal) setPreviewSide('after'); }, [proposal]);

  const di = useDocumentImport();
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);

  // JSON import: stage it (do NOT apply) → preview + AI refine → apply the result.
  function onPickJson(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseEnvelope(String(reader.result ?? ''));
      if (!res.ok) {
        const key = res.error === 'invalid_json' ? 'importJsonErrInvalid' : res.error === 'unsupported_version' ? 'importJsonErrVersion' : 'importJsonErrSchema';
        setFeedback({ kind: 'error', text: t(key) });
        return;
      }
      setStaged({ canvasState: res.canvasState, datasources: res.datasources });
      setStagedCmd('');
      setStagedFeedback(null);
    };
    reader.readAsText(file);
  }

  // Refine the STAGED canvas with the AI (operates on the staged JSON, not the live
  // canvas). The result updates the staged preview; nothing is applied yet.
  async function refineStaged() {
    const cmd = stagedCmd.trim();
    if (!cmd || stagedLoading || !staged) return;
    setStagedLoading(true);
    setStagedFeedback(null);
    try {
      const res = await fetch('/api/reports/designer/copilot', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd, canvasState: staged.canvasState, language: locale, scope: 'page' }),
      });
      if (!res.ok) throw new Error('error');
      const data = await res.json() as CopilotResponse;
      const skippedNote = data.skipped.length ? ` · ${t('skipped', { count: data.skipped.length })}` : '';
      if (data.applied > 0) {
        setStaged((prev) => (prev ? { ...prev, canvasState: data.canvasState } : prev));
        setStagedFeedback({ kind: 'ok', text: t('applied', { count: data.applied }) + skippedNote });
        setStagedCmd('');
      } else {
        setStagedFeedback({ kind: 'none', text: t('nothingChanged') + skippedNote });
      }
    } catch {
      setStagedFeedback({ kind: 'error', text: t('error') });
    } finally {
      setStagedLoading(false);
    }
  }

  function applyStaged() {
    if (!staged) return;
    onImportCanvas?.(staged.canvasState, staged.datasources);
    setStaged(null);
    setStagedCmd('');
    setStagedFeedback(null);
  }

  // Current selection (across page + header/footer), to drive the element scope.
  const selected = useMemo<CanvasElement[]>(() => {
    const ids = new Set(canvasState.selectedElementIds);
    if (!ids.size) return [];
    const page = canvasState.pages.find((p) => p.id === canvasState.selectedPageId) ?? canvasState.pages[0];
    const all = [...(page?.elements ?? []), ...(canvasState.header?.elements ?? []), ...(canvasState.footer?.elements ?? [])];
    return all.filter((e) => ids.has(e.id));
  }, [canvasState]);
  const selectedType = selected.length === 1 ? selected[0]!.type : undefined;

  // If the element scope loses its selection, fall back to the whole-template scope —
  // but NOT while a pick is in progress (we're waiting for the user to click one).
  useEffect(() => { if (scope === 'element' && selected.length === 0 && !pickingElement) setScope('page'); }, [scope, selected.length, pickingElement]);

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void di.analyze(file, importInstruction.trim() || undefined);
  }

  async function onGenerate(am: ApplyMode) {
    const res = await di.generate(am);
    if (!res) return;
    if (am === 'create' && res.templateId) { window.location.assign(`/reports/designer/${res.templateId}`); return; }
    onApply(res.canvasState);
    di.reset();
  }

  function logSession(cmd: string, status: HistoryStatus, summary: string) {
    setSession((prev) => [{ command: cmd, status, summary }, ...prev].slice(0, 20));
  }

  async function run() {
    const cmd = command.trim();
    if (!cmd || loading) return;
    setRecents(saveRecent(cmd));
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/reports/designer/copilot', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: cmd,
          canvasState,
          language: locale,
          scope,
          ...(scope === 'element' ? { selectedElementIds: selected.map((e) => e.id) } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
        throw new Error(body.error?.code ?? `error_${res.status}`);
      }
      const data = await res.json() as CopilotResponse;
      const skippedNote = data.skipped.length ? ` · ${t('skipped', { count: data.skipped.length })}` : '';
      if (data.applied > 0 && data.impact.level === 'local') {
        onApply(data.canvasState);
        const text = t('applied', { count: data.applied }) + skippedNote;
        setFeedback({ kind: 'ok', text });
        logSession(cmd, 'applied', text);
        setCommand('');
      } else if (data.applied > 0) {
        setProposal({ canvasState: data.canvasState, changes: data.changes, impact: data.impact, skipped: data.skipped });
      } else {
        setProposal({ canvasState: data.canvasState, changes: [], impact: data.impact, skipped: data.skipped });
        logSession(cmd, 'none', t('nothingChanged') + skippedNote);
      }
    } catch {
      setFeedback({ kind: 'error', text: t('error') });
      logSession(cmd, 'error', t('error'));
    } finally {
      setLoading(false);
    }
  }

  function applyProposal() {
    if (!proposal) return;
    onApply(proposal.canvasState);
    const skippedNote = proposal.skipped.length ? ` · ${t('skipped', { count: proposal.skipped.length })}` : '';
    const text = t('applied', { count: proposal.changes.length }) + skippedNote;
    setFeedback({ kind: 'ok', text });
    logSession(command.trim() || '—', 'applied', text);
    setProposal(null);
    setCommand('');
  }

  if (!visible) return null;

  const feedbackColor =
    feedback?.kind === 'error' ? 'var(--color-danger, #ef4444)' :
    feedback?.kind === 'none' ? 'var(--color-text-secondary)' : 'var(--color-success, #16a34a)';
  const importStatus =
    di.status === 'analyzing' ? t('statusAnalyzing') :
    di.status === 'converting' ? t('statusConverting') :
    di.status === 'generating' || di.status === 'refining' ? t('statusGenerating') : null;
  const chipKeys = scope === 'page' ? PAGE_CHIPS : (selectedType && ELEMENT_CHIPS[selectedType]) ?? GENERIC_CHIPS;

  const segBtn = (active: boolean): React.CSSProperties => ({
    flex: 1, fontSize: 12, padding: '6px 8px', borderRadius: 8, cursor: 'pointer',
    border: `1.5px solid ${active ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
    background: active ? 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)',
    color: active ? 'var(--color-primary, #2563eb)' : 'var(--color-fg, #111827)',
    display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center',
  });

  return (
    <div
      style={{
        position: 'absolute', top: 0, right: 0, bottom: 0, width: 340, maxWidth: '70%', zIndex: 60,
        flexShrink: 0, borderLeft: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)',
        display: 'flex', flexDirection: 'column', boxShadow: '-4px 0 16px rgba(0,0,0,0.08)',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--color-border)' }}>
        <i className="pi pi-sparkles" style={{ color: 'var(--color-primary, #2563eb)' }} />
        <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--color-fg)', flex: 1 }}>{t('assistantTitle')}</span>
        <button type="button" onClick={onClose} aria-label={t('close')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-muted)', padding: 2 }}>
          <i className="pi pi-times" style={{ fontSize: 12 }} />
        </button>
      </div>

      {/* Always-present (hidden) file inputs so import works from the dropzones. */}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" style={{ display: 'none' }} onChange={onPickFile} />
      <input ref={jsonRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={onPickJson} />

      {/* Mode selector */}
      <div style={{ display: 'flex', gap: 8, padding: '10px 12px 0' }}>
        <button type="button" style={segBtn(mode === 'edit')} onClick={() => setMode('edit')}><i className="pi pi-pencil" style={{ fontSize: 12 }} />{t('modeEdit')}</button>
        <button type="button" style={segBtn(mode === 'import')} onClick={() => setMode('import')}><i className="pi pi-file-import" style={{ fontSize: 12 }} />{t('modeImport')}</button>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {mode === 'edit' ? (
          <>
            {/* Scope */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" style={segBtn(scope === 'page')} onClick={() => setScope('page')}><i className="pi pi-file" style={{ fontSize: 12 }} />{t('scopePage')}</button>
                <button
                  type="button"
                  style={segBtn(scope === 'element')}
                  onClick={() => { setScope('element'); if (selected.length === 0) onRequestPick?.(); }}
                >
                  <i className={`pi ${pickingElement && selected.length === 0 ? 'pi-spin pi-spinner' : 'pi-bullseye'}`} style={{ fontSize: 12 }} />
                  {selectedType
                    ? t('scopeElementWith', { type: EL_KEY[selectedType] ? tp(EL_KEY[selectedType] as Parameters<typeof tp>[0]) : selectedType })
                    : t('scopeElement')}
                </button>
              </div>
              <span style={{ fontSize: 11, color: pickingElement && selected.length === 0 ? 'var(--color-primary, #2563eb)' : 'var(--color-text-secondary)' }}>
                {scope === 'element'
                  ? (selected.length ? t('scopeNoteElement') : t('scopePickHint'))
                  : t('scopeNotePage')}
              </span>
            </div>

            {/* Prompt */}
            <textarea
              ref={inputRef}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void run(); } }}
              placeholder={t('placeholder')}
              rows={3}
              disabled={loading}
              className="w-full rounded-lg border border-[var(--color-border)] p-2 text-sm focus:border-primary focus:outline-none"
              style={{ resize: 'vertical' }}
            />
            {/* Contextual quick chips */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {chipKeys.map((k) => {
                const text = t(k as Parameters<typeof t>[0]);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => { setCommand(text); inputRef.current?.focus(); }}
                    disabled={loading}
                    style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, border: '1px solid var(--color-border, #e5e7eb)', background: 'var(--color-surface-2, #f9fafb)', color: 'var(--color-muted, #6b7280)', cursor: loading ? 'default' : 'pointer' }}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            <Button label={t('send')} icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-send'} size="small" disabled={loading || !command.trim()} onClick={() => void run()} />
            {feedback && <span style={{ fontSize: 11, color: feedbackColor }}>{feedback.text}</span>}

            {/* Session history */}
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('historyTitle')}</div>
              {session.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--color-faint, #9ca3af)', fontStyle: 'italic' }}>{t('historyEmpty')}</div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {session.map((e, i) => (
                    <li key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', fontSize: 12 }}>
                      <i className={`pi ${e.status === 'applied' ? 'pi-check-circle' : e.status === 'error' ? 'pi-times-circle' : 'pi-info-circle'}`} style={{ fontSize: 12, marginTop: 2, color: e.status === 'applied' ? 'var(--color-success, #16a34a)' : e.status === 'error' ? 'var(--color-danger, #dc2626)' : 'var(--color-muted)' }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ color: 'var(--color-fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.command}</div>
                        <div style={{ color: 'var(--color-muted)', fontSize: 11 }}>{e.summary}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          /* ── Import mode ── */
          <>
            {/* Sub-choice: AI document recognition (PDF/image) vs direct canvas JSON */}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={segBtn(importKind === 'doc')} onClick={() => setImportKind('doc')}><i className="pi pi-image" style={{ fontSize: 12 }} />{t('importKindDoc')}</button>
              <button type="button" style={segBtn(importKind === 'json')} onClick={() => setImportKind('json')}><i className="pi pi-code" style={{ fontSize: 12 }} />{t('importKindJson')}</button>
            </div>

            {importKind === 'doc' ? (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', background: 'color-mix(in srgb, var(--color-warning) 14%, var(--color-surface, #fff))', border: '1px solid color-mix(in srgb, var(--color-warning) 40%, transparent)', borderRadius: 8, fontSize: 12, color: 'var(--color-warning, #b45309)' }}>
                  <i className="pi pi-exclamation-triangle" style={{ marginTop: 1 }} />
                  <span>{t('importGlobalNotice')}</span>
                </div>

                {/* Dropzone with clear, prominent status */}
                <button
                  type="button"
                  onClick={() => { if (!importStatus) fileRef.current?.click(); }}
                  disabled={!!importStatus}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '24px 16px', borderRadius: 10, cursor: importStatus ? 'default' : 'pointer',
                    border: `2px dashed ${importStatus ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
                    background: importStatus ? 'color-mix(in srgb, var(--color-primary) 8%, var(--color-surface, #fff))' : 'var(--color-surface-2, #f9fafb)',
                  }}
                >
                  {importStatus ? (
                    <>
                      <i className="pi pi-spin pi-spinner" style={{ fontSize: 22, color: 'var(--color-primary, #2563eb)' }} />
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-primary, #2563eb)' }}>{importStatus}</span>
                    </>
                  ) : (
                    <>
                      <i className="pi pi-cloud-upload" style={{ fontSize: 24, color: 'var(--color-muted, #6b7280)' }} />
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-fg, #111827)' }}>{t('importDropzone')}</span>
                      <span style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)' }}>{t('importFormats')}</span>
                    </>
                  )}
                </button>

                {/* Optional import instructions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{t('importInstructionLabel')}</label>
                  <input
                    type="text"
                    value={importInstruction}
                    onChange={(e) => setImportInstruction(e.target.value)}
                    placeholder={t('importInstructionPlaceholder')}
                    disabled={!!importStatus}
                    className="w-full rounded-lg border border-[var(--color-border)] p-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', background: 'var(--color-surface-2, #f9fafb)', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8, fontSize: 12, color: 'var(--color-muted, #6b7280)' }}>
                  <i className="pi pi-info-circle" style={{ marginTop: 1 }} />
                  <span>{t('importJsonNotice')}</span>
                </div>

                <button
                  type="button"
                  onClick={() => jsonRef.current?.click()}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '24px 16px', borderRadius: 10, cursor: 'pointer',
                    border: '2px dashed var(--color-border, #e5e7eb)', background: 'var(--color-surface-2, #f9fafb)',
                  }}
                >
                  <i className="pi pi-cloud-upload" style={{ fontSize: 24, color: 'var(--color-muted, #6b7280)' }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-fg, #111827)' }}>{t('importJsonDropzone')}</span>
                  <span style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)' }}>.json</span>
                </button>

                {feedback && <span style={{ fontSize: 11, color: feedbackColor }}>{feedback.text}</span>}
              </>
            )}
          </>
        )}
      </div>

      {/* Change proposal (modal) — visual preview of the proposed canvas with a
          Before/After toggle and changed-element highlighting, plus the text
          summary, so the user SEES the change (not just reads it) before applying. */}
      <Dialog
        visible={!!proposal}
        onHide={() => setProposal(null)}
        showHeader={false}
        modal
        dismissableMask={false}
        contentStyle={{ padding: 0, borderRadius: 8, overflow: 'hidden' }}
        style={{ width: 'min(920px, 96vw)' }}
      >
        {proposal && (() => {
          const previewCanvas = previewSide === 'after' ? proposal.canvasState : canvasState;
          const highlightIds = previewSide === 'after'
            ? [...(proposalDiff?.added ?? []), ...(proposalDiff?.modified ?? [])]
            : [...(proposalDiff?.removed ?? []), ...(proposalDiff?.modified ?? [])];
          const toggleBtn = (side: 'before' | 'after'): React.CSSProperties => ({ ...segBtn(previewSide === side), flex: '0 0 auto', padding: '5px 14px' });
          return (
            <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '88vh' }}>
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
                <i className="pi pi-sparkles" style={{ color: 'var(--color-primary, #2563eb)' }} />
                <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-fg)', flex: 1 }}>{tp('title')}</span>
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, color: '#fff', background: LEVEL_COLOR[proposal.impact.level] }}>{tp(`level_${proposal.impact.level}`)}</span>
                <button type="button" onClick={() => setProposal(null)} aria-label={tp('cancel')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-muted)', padding: 2 }}>
                  <i className="pi pi-times" style={{ fontSize: 13 }} />
                </button>
              </div>

              {/* Before / After toggle + highlight hint */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderBottom: '1px solid var(--color-border)' }}>
                <button type="button" style={toggleBtn('before')} onClick={() => setPreviewSide('before')}>{tp('before')}</button>
                <button type="button" style={toggleBtn('after')} onClick={() => setPreviewSide('after')}>{tp('after')}</button>
                <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginLeft: 'auto' }}>{tp('highlightHint')}</span>
              </div>

              {/* Visual preview of the selected side (changed elements highlighted) */}
              <div style={{ height: 420, borderBottom: '1px solid var(--color-border)', minHeight: 0 }}>
                <LivePreviewPanel canvasState={previewCanvas} selectedElementIds={highlightIds} templateId={templateId} datasources={datasources} />
              </div>

              {/* Text summary (scrollable) */}
              <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
                <AiProposalSummary changes={proposal.changes} impact={proposal.impact} skipped={proposal.skipped} />
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}>
                <Button label={tp('cancel')} text severity="secondary" size="small" onClick={() => setProposal(null)} />
                {proposal.changes.length > 0 && <Button label={tp('apply')} icon="pi pi-check" size="small" onClick={applyProposal} />}
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* Imported-JSON staging: preview the imported canvas, refine it with the AI,
          and apply only the final result (never applied directly). */}
      <Dialog
        visible={!!staged}
        onHide={() => setStaged(null)}
        showHeader={false}
        modal
        dismissableMask={false}
        contentStyle={{ padding: 0, borderRadius: 8, overflow: 'hidden' }}
        style={{ width: 'min(920px, 96vw)' }}
      >
        {staged && (
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '88vh' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
              <i className="pi pi-eye" style={{ color: 'var(--color-primary, #2563eb)' }} />
              <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-fg)', flex: 1 }}>{t('stagingTitle')}</span>
              <button type="button" onClick={() => setStaged(null)} aria-label={t('stagingCancel')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-muted)', padding: 2 }}>
                <i className="pi pi-times" style={{ fontSize: 13 }} />
              </button>
            </div>

            {/* Live preview of the staged canvas */}
            <div style={{ height: 440, borderBottom: '1px solid var(--color-border)', minHeight: 0 }}>
              <LivePreviewPanel canvasState={staged.canvasState} selectedElementIds={[]} templateId={templateId} datasources={staged.datasources} />
            </div>

            {/* AI refine + apply */}
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('stagingHint')}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={stagedCmd}
                  onChange={(e) => setStagedCmd(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void refineStaged(); } }}
                  placeholder={t('placeholder')}
                  disabled={stagedLoading}
                  className="w-full rounded-lg border border-[var(--color-border)] p-2 text-sm focus:border-primary focus:outline-none"
                  style={{ flex: 1 }}
                />
                <Button label={t('send')} icon={stagedLoading ? 'pi pi-spin pi-spinner' : 'pi pi-send'} size="small" disabled={stagedLoading || !stagedCmd.trim()} onClick={() => void refineStaged()} />
              </div>
              {stagedFeedback && (
                <span style={{ fontSize: 11, color: stagedFeedback.kind === 'error' ? 'var(--color-danger, #ef4444)' : stagedFeedback.kind === 'none' ? 'var(--color-text-secondary)' : 'var(--color-success, #16a34a)' }}>{stagedFeedback.text}</span>
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 2 }}>
                <Button label={t('stagingCancel')} text severity="secondary" size="small" onClick={() => setStaged(null)} disabled={stagedLoading} />
                <Button label={t('stagingApply')} icon="pi pi-check" size="small" onClick={applyStaged} disabled={stagedLoading} />
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* Import error (any mode) */}
      {di.status === 'error' && (
        <ImportErrorBanner errorCode={di.errorCode} errorDetail={di.errorDetail} onRetry={undefined} onDismiss={di.reset} />
      )}

      {/* Import review (modal) — reused as-is */}
      <Dialog
        visible={di.status === 'review' || di.status === 'generating' || di.status === 'refining'}
        onHide={() => { if (di.status !== 'generating' && di.status !== 'refining') di.reset(); }}
        showHeader={false}
        modal
        dismissableMask={false}
        contentStyle={{ padding: 0, borderRadius: 8, overflow: 'hidden' }}
        style={{ width: 'min(760px, 94vw)' }}
      >
        {di.spec && (
          <DocumentImportReviewPanel
            spec={di.spec}
            busy={di.status === 'generating' || di.status === 'refining'}
            onDeleteBlock={di.deleteBlock}
            onSetBlockType={di.setBlockType}
            onGenerate={(am) => void onGenerate(am)}
            onCancel={di.reset}
            onRefine={(instruction) => void di.refine(instruction)}
            refining={di.status === 'refining'}
            previewImage={di.previewImage}
            previewMimeType={di.previewMimeType}
            onSetBlockBbox={di.setBlockBbox}
            onSetBlockBinding={di.setBlockBinding}
          />
        )}
      </Dialog>
    </div>
  );
}
