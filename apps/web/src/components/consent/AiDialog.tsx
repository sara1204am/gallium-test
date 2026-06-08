'use client';

// AI dialog — Draft · Improve · Audit GDPR · Translate. Ported from the
// prototype's ai.jsx but wired to the real endpoints in lib/api/consent. Each
// mode has idle → thinking → result phases.
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  aiAuditContent,
  aiDraftAgreement,
  aiImproveContent,
  aiTranslateContent,
} from '@/lib/api/consent';
import { CONSENT_LANGS, langInfo } from './lib';
import { AiThinking, Dialog, Icon, InfoBox, LangPill, Prose, type ToastType } from './ui';
import type { AiAction, AiContext } from './ConsentTranslationEditor';

export type AiApplyResult =
  | { kind: 'draft'; title: string; content: string }
  | { kind: 'improve'; content: string }
  | { kind: 'translate'; translations: Array<{ lang: string; title: string; content: string }> };

type Phase = 'idle' | 'thinking' | 'result';

interface DraftResult {
  title: string;
  content: string;
}
interface ImproveResult {
  content: string;
  changes: string[];
}
interface AuditResult {
  compliant: boolean;
  issues: string[];
  suggestions: string[];
}
interface TranslateResult {
  translations: Array<{ lang: string; title: string; content: string }>;
}

export function AiDialog({
  open,
  mode,
  ctx,
  onClose,
  onApply,
  toast,
}: {
  open: boolean;
  mode: AiAction | null;
  ctx: AiContext;
  onClose: () => void;
  onApply: (result: AiApplyResult) => void;
  toast: (type: ToastType, title: string, msg?: string) => void;
}) {
  const t = useTranslations('consent');
  const [phase, setPhase] = useState<Phase>('idle');
  const [prompt, setPrompt] = useState('');
  const [targets, setTargets] = useState<string[]>([]);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [improve, setImprove] = useState<ImproveResult | null>(null);
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [translate, setTranslate] = useState<TranslateResult | null>(null);

  const sourceLang = ctx.lang ?? 'en';
  const allTargets = Object.keys(CONSENT_LANGS).filter((k) => k !== sourceLang);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset/auto-run keyed on open+mode
  useEffect(() => {
    if (!open) {
      setPhase('idle');
      setPrompt('');
      setTargets([]);
      setDraft(null);
      setImprove(null);
      setAudit(null);
      setTranslate(null);
      return;
    }
    if (mode === 'improve' || mode === 'audit') void run();
  }, [open, mode]);

  async function run(opts?: { prompt?: string; targets?: string[] }) {
    setPhase('thinking');
    try {
      if (mode === 'draft') {
        setDraft(await aiDraftAgreement({ prompt: opts?.prompt ?? prompt, lang: sourceLang }));
      } else if (mode === 'improve') {
        const r = await aiImproveContent({ content: ctx.content ?? '', lang: sourceLang });
        setImprove({ content: r.improved, changes: r.changes });
      } else if (mode === 'audit') {
        setAudit(await aiAuditContent({ content: ctx.content ?? '' }));
      } else if (mode === 'translate') {
        const tg = opts?.targets ?? targets;
        const results = await Promise.all(
          tg.map(async (lang) => {
            const r = await aiTranslateContent({
              content: ctx.content ?? '',
              sourceLang,
              targetLang: lang,
            });
            return { lang, title: r.title, content: r.content };
          }),
        );
        setTranslate({ translations: results });
      }
      setPhase('result');
    } catch {
      toast('error', t('ai.failedTitle'), t('ai.failedMsg'));
      onClose();
    }
  }

  if (!open || !mode) return null;

  const meta: Record<AiAction, { title: string; sub: string; icon: string; size?: 'lg'; thinking: string }> = {
    draft: { title: t('ai.draftTitle'), sub: t('ai.draftSub'), icon: 'bolt', size: 'lg', thinking: t('ai.draftThinking') },
    improve: { title: t('ai.improveTitle'), sub: t('ai.improveSub'), icon: 'pencil', size: 'lg', thinking: t('ai.improveThinking') },
    audit: { title: t('ai.auditTitle'), sub: t('ai.auditSub'), icon: 'shield', size: 'lg', thinking: t('ai.auditThinking') },
    translate: { title: t('ai.translateTitle'), sub: t('ai.translateSub'), icon: 'language', size: 'lg', thinking: t('ai.translateThinking') },
  };
  const m = meta[mode];

  /* footer */
  let footer: React.ReactNode = null;
  let footBetween = false;
  if (phase === 'thinking') {
    footer = <button type="button" className="g-btn g-btn-secondary" disabled>{t('ai.working')}</button>;
  } else if (phase === 'idle' && mode === 'draft') {
    footer = (
      <>
        <button type="button" className="g-btn g-btn-text" onClick={onClose}>{t('actions.cancel')}</button>
        <button type="button" className="g-btn" style={{ background: 'var(--cx-ai-grad)', color: '#fff' }} disabled={prompt.trim().length < 10} onClick={() => run({ prompt })}>
          <Icon name="bolt" />{t('ai.generate')}
        </button>
      </>
    );
  } else if (phase === 'idle' && mode === 'translate') {
    footer = (
      <>
        <button type="button" className="g-btn g-btn-text" onClick={onClose}>{t('actions.cancel')}</button>
        <button type="button" className="g-btn" style={{ background: 'var(--cx-ai-grad)', color: '#fff' }} disabled={targets.length === 0} onClick={() => run({ targets })}>
          <Icon name="language" />{t('ai.translateTo', { count: targets.length })}
        </button>
      </>
    );
  } else if (phase === 'result' && mode === 'draft' && draft) {
    footer = (
      <>
        <button type="button" className="g-btn g-btn-text" onClick={onClose}>{t('ai.discard')}</button>
        <button type="button" className="g-btn g-btn-primary" onClick={() => { onApply({ kind: 'draft', ...draft }); toast('success', t('ai.draftApplied')); onClose(); }}>
          <Icon name="check" />{t('ai.applyToEditor')}
        </button>
      </>
    );
  } else if (phase === 'result' && mode === 'improve' && improve) {
    footer = (
      <>
        <button type="button" className="g-btn g-btn-text" onClick={onClose}>{t('ai.keepOriginal')}</button>
        <button type="button" className="g-btn g-btn-primary" onClick={() => { onApply({ kind: 'improve', content: improve.content }); toast('success', t('ai.improveApplied')); onClose(); }}>
          <Icon name="check" />{t('ai.applyImprovements')}
        </button>
      </>
    );
  } else if (phase === 'result' && mode === 'audit') {
    footBetween = true;
    footer = (
      <>
        <button type="button" className="g-btn g-btn-secondary" onClick={() => run()}><Icon name="refresh" />{t('ai.rerun')}</button>
        <button type="button" className="g-btn g-btn-primary" onClick={onClose}>{t('actions.done')}</button>
      </>
    );
  } else if (phase === 'result' && mode === 'translate' && translate) {
    const n = translate.translations.length;
    footer = (
      <>
        <button type="button" className="g-btn g-btn-text" onClick={onClose}>{t('ai.discard')}</button>
        <button type="button" className="g-btn g-btn-primary" onClick={() => { onApply({ kind: 'translate', translations: translate.translations }); toast('success', t('ai.translationsAdded', { count: n })); onClose(); }}>
          <Icon name="check" />{t('ai.addTranslations', { count: n })}
        </button>
      </>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size={m.size}
      footBetween={footBetween}
      title={
        <span className="cx-row" style={{ gap: 9 }}>
          <span className="cx-ai-grad"><Icon name={m.icon} style={{ fontSize: 13 }} /></span>
          {m.title}
        </span>
      }
      subtitle={m.sub}
      footer={footer}
    >
      {mode === 'draft' && phase === 'idle' && (
        <div>
          <label className="g-label">{t('ai.draftPromptLabel')}</label>
          <textarea
            className="g-input"
            placeholder={t('ai.draftPromptPlaceholder')}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            style={{ minHeight: 120 }}
          />
          <div className="cx-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
            <span className="cx-muted" style={{ fontSize: 12 }}>{t('ai.outputLanguage', { lang: langInfo(sourceLang).label })}</span>
            <span className="cx-muted" style={{ fontSize: 12 }}>{prompt.trim().length}/2000</span>
          </div>
        </div>
      )}

      {mode === 'translate' && phase === 'idle' && (
        <div className="cx-col" style={{ gap: 16 }}>
          <InfoBox tone="blue" icon="language">{t('ai.translateInfo', { lang: langInfo(sourceLang).label })}</InfoBox>
          <div>
            <div className="cx-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <span className="cx-muted" style={{ fontSize: 13 }}>{t('ai.translatePick')}</span>
              <button type="button" className="g-btn g-btn-sm g-btn-text" onClick={() => setTargets(targets.length === allTargets.length ? [] : allTargets.slice())}>
                <Icon name={targets.length === allTargets.length ? 'times' : 'check-square'} />
                {targets.length === allTargets.length ? t('ai.clearAll') : t('ai.selectAll')}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
              {allTargets.map((l) => {
                const L = langInfo(l);
                const on = targets.includes(l);
                return (
                  <button
                    type="button"
                    key={l}
                    onClick={() => setTargets((ts) => (on ? ts.filter((x) => x !== l) : [...ts, l]))}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
                      border: `1.5px solid ${on ? 'var(--g-primary)' : 'var(--g-border)'}`,
                      background: on ? 'var(--g-primary-soft)' : 'var(--g-surface)',
                    }}
                  >
                    <span className={`g-check ${on ? 'checked' : ''}`}>{on && <Icon name="check" style={{ fontSize: 10 }} />}</span>
                    <span style={{ fontSize: 15 }}>{L.flag}</span>
                    <span style={{ fontSize: 13, fontWeight: on ? 600 : 500, color: on ? 'var(--g-primary)' : 'var(--g-text-2)' }}>{L.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {phase === 'thinking' && <AiThinking label={m.thinking} />}

      {phase === 'result' && mode === 'draft' && draft && (
        <div className="cx-col" style={{ gap: 12 }}>
          <div className="cx-ai-diff-head"><Icon name="sparkles" style={{ color: 'var(--cx-violet)' }} />{t('ai.generatedDraft')}</div>
          <div className="g-card g-card-pad">
            <Prose html={draft.content} style={{ maxHeight: 320, overflowY: 'auto' }} />
          </div>
        </div>
      )}

      {phase === 'result' && mode === 'improve' && improve && (
        <div className="cx-col" style={{ gap: 14 }}>
          <div className="cx-ai-diff">
            <div className="cx-ai-diff-col">
              <div className="cx-ai-diff-head"><Icon name="file" />{t('ai.original')}</div>
              <Prose html={ctx.content ?? ''} style={{ maxHeight: 260, overflowY: 'auto', fontSize: 13 }} />
            </div>
            <div className="cx-ai-diff-col">
              <div className="cx-ai-diff-head" style={{ color: 'var(--g-success)' }}><Icon name="check-circle" />{t('ai.improved')}</div>
              <Prose html={improve.content} style={{ maxHeight: 260, overflowY: 'auto', fontSize: 13 }} />
            </div>
          </div>
          <div className="cx-col" style={{ gap: 8 }}>
            <strong style={{ fontSize: 13 }}>{t('ai.whatChanged')}</strong>
            {improve.changes.map((c) => (
              <div className="cx-row" key={c} style={{ gap: 9, alignItems: 'flex-start' }}>
                <Icon name="arrow-right" style={{ fontSize: 11, color: 'var(--g-primary)', marginTop: 4 }} />
                <span style={{ fontSize: 13, color: 'var(--g-text-2)' }}>{c}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {phase === 'result' && mode === 'audit' && audit && (
        <div className="cx-col" style={{ gap: 16 }}>
          <div className={`cx-ai-score ${audit.compliant ? 'ok' : 'bad'}`}>
            <div className="cx-ai-score-ring" style={{ background: audit.compliant ? 'var(--g-success-bg)' : 'var(--g-type-warning-bg)', color: audit.compliant ? 'var(--g-success)' : 'var(--g-warn)' }}>
              <Icon name={audit.compliant ? 'check' : 'exclamation-triangle'} />
            </div>
            <div className="cx-col" style={{ gap: 2 }}>
              <strong style={{ fontSize: 15, color: audit.compliant ? 'var(--g-success)' : 'var(--g-warn)' }}>
                {audit.compliant ? t('ai.compliant') : t('ai.needsAttention')}
              </strong>
              <span className="cx-muted" style={{ fontSize: 13 }}>{t('ai.auditSummary', { issues: audit.issues.length })}</span>
            </div>
          </div>
          <div className="cx-ai-checklist">
            {audit.issues.map((iss) => (
              <div className="cx-ai-check fail" key={iss}>
                <Icon name="times-circle" />
                <div><div className="cx-ai-check-title">{t('ai.issue')}</div><div className="cx-ai-check-desc">{iss}</div></div>
              </div>
            ))}
            {audit.suggestions.map((s) => (
              <div className="cx-ai-check warn" key={s}>
                <Icon name="exclamation-triangle" />
                <div><div className="cx-ai-check-title">{t('ai.suggestion')}</div><div className="cx-ai-check-desc">{s}</div></div>
              </div>
            ))}
            {audit.issues.length === 0 && audit.suggestions.length === 0 && (
              <div className="cx-ai-check pass"><Icon name="check-circle" /><div className="cx-ai-check-title">{t('ai.allGood')}</div></div>
            )}
          </div>
          <InfoBox tone="amber" icon="info-circle">{t('ai.guidanceOnly')}</InfoBox>
        </div>
      )}

      {phase === 'result' && mode === 'translate' && translate && (
        <div className="cx-col" style={{ gap: 12 }}>
          <div className="cx-row" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 13 }}>{t('ai.translationsGenerated', { count: translate.translations.length })}</strong>
            <span className="cx-muted" style={{ fontSize: 12 }}><Icon name="verified" style={{ marginRight: 4 }} />{t('ai.meaningPreserved')}</span>
          </div>
          <div className="cx-col" style={{ gap: 10, maxHeight: 360, overflowY: 'auto' }}>
            {translate.translations.map((tr) => (
              <div className="g-card" key={tr.lang} style={{ padding: 14 }}>
                <div className="cx-row cx-wrap" style={{ justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                  <LangPill lang={tr.lang} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--g-text)' }}>{tr.title}</span>
                </div>
                <Prose html={tr.content} className="cx-prose-fade" style={{ fontSize: 12.5 }} />
              </div>
            ))}
          </div>
        </div>
      )}
    </Dialog>
  );
}
