'use client';

// Create wizard (/admin/consent/new). 3 steps: Details → Translation → Review.
// Ported from screens-wizard.jsx, wired to the real create/translate/activate
// endpoints. AI-generated extra translations are collected non-destructively.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  type ConsentAudience,
  createConsentAgreement,
  setConsentActive,
  upsertTranslation,
} from '@/lib/api/consent';
import { fmtDate, htmlTextLength, langInfo } from './lib';
import { AiDialog, type AiApplyResult } from './AiDialog';
import { ConsentTranslationEditor, type AiAction, type AiContext } from './ConsentTranslationEditor';
import {
  AudienceTag,
  Field,
  Icon,
  InfoBox,
  LangPill,
  Prose,
  Segmented,
  Steps,
  Switch,
  Toaster,
  useToasts,
} from './ui';

interface ExtraTranslation {
  lang: string;
  title: string;
  content: string;
}

export function ConsentWizard({ initialAudience = 'subject' }: { initialAudience?: ConsentAudience }) {
  const t = useTranslations('consent');
  const router = useRouter();
  const qc = useQueryClient();
  const { toasts, toast, dismiss } = useToasts();

  const [step, setStep] = useState(0);
  const [audience, setAudience] = useState<ConsentAudience>(initialAudience);
  const [versionId, setVersionId] = useState('');
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [activateNow, setActivateNow] = useState(true);

  const [lang, setLang] = useState('en');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [defaultLang, setDefaultLang] = useState(true);
  const [seedKey, setSeedKey] = useState(0);
  const [extras, setExtras] = useState<ExtraTranslation[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [ai, setAi] = useState<{ open: boolean; mode: AiAction | null; ctx: AiContext }>({ open: false, mode: null, ctx: {} });

  function onAi(action: AiAction, ctx: AiContext) {
    setAi({ open: true, mode: action, ctx });
  }
  function applyAi(result: AiApplyResult) {
    if (result.kind === 'draft') {
      setTitle(result.title);
      setContent(result.content);
      setSeedKey((k) => k + 1);
    } else if (result.kind === 'improve') {
      setContent(result.content);
      setSeedKey((k) => k + 1);
    } else if (result.kind === 'translate') {
      setExtras((prev) => {
        const map = new Map(prev.map((x) => [x.lang, x]));
        for (const tr of result.translations) {
          if (tr.lang !== lang) map.set(tr.lang, { lang: tr.lang, title: tr.title, content: tr.content });
        }
        return [...map.values()];
      });
    }
  }

  function validateStep1() {
    const e: Record<string, string> = {};
    if (!versionId.trim()) e.versionId = t('wizard.errVersionRequired');
    else if (!/^[\w.\-]+$/.test(versionId)) e.versionId = t('wizard.errVersionPattern');
    if (hasExpiry && !expiresAt) e.expiresAt = t('wizard.errExpiryRequired');
    setErrors(e);
    return Object.keys(e).length === 0;
  }
  function validateStep2() {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = t('wizard.errTitleRequired');
    if (htmlTextLength(content) < 10) e.content = t('wizard.errContentRequired');
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (step === 0 && !validateStep1()) return;
    if (step === 1 && !validateStep2()) return;
    setStep((s) => Math.min(2, s + 1));
  }

  async function finish() {
    setSubmitting(true);
    try {
      const ag = await createConsentAgreement({
        versionId: versionId.trim(),
        audience,
        expiresAt: hasExpiry && expiresAt ? new Date(expiresAt).toISOString() : null,
      });
      await upsertTranslation(ag.id, { lang, defaultLang: true, title: title.trim(), content });
      for (const ex of extras.filter((x) => x.lang !== lang)) {
        await upsertTranslation(ag.id, { lang: ex.lang, defaultLang: false, title: ex.title, content: ex.content });
      }
      if (activateNow) await setConsentActive(ag.id, true);
      await qc.invalidateQueries({ queryKey: ['consent-agreements'] });
      toast('success', activateNow ? t('toast.createdActivated') : t('toast.created'));
      router.push(`/admin/consent/${ag.id}`);
    } catch {
      toast('error', t('toast.createFailed'));
      setSubmitting(false);
    }
  }

  const langLabel = langInfo(lang).label;
  const shownExtras = extras.filter((x) => x.lang !== lang);

  return (
    <div className="cx" style={{ maxWidth: 880, margin: '0 auto' }}>
      <div className="g-card cx-card-pad" style={{ padding: '22px 24px', marginBottom: 22 }}>
        <Steps current={step} steps={[t('wizard.stepDetails'), t('wizard.stepTranslation'), t('wizard.stepReview')]} />
      </div>

      <div className="g-card">
        {step === 0 && (
          <div className="cx-col" style={{ gap: 22, padding: '22px 24px' }}>
            <Field label={t('wizard.audience')} required hint={t('wizard.audienceHint')}>
              <Segmented<ConsentAudience>
                value={audience}
                onChange={setAudience}
                options={[{ value: 'staff', label: t('audience.staff') }, { value: 'subject', label: t('audience.subjects') }]}
              />
            </Field>
            <div className="cx-grid-2">
              <Field label={t('wizard.versionId')} required error={errors.versionId} hint={t('wizard.versionHint')}>
                <input className={`g-input ${errors.versionId ? 'invalid' : ''}`} placeholder="e.g. subject-3.1" value={versionId} onChange={(e) => setVersionId(e.target.value)} data-testid="wizard-version-input" />
              </Field>
              <Field label={t('wizard.expiry')}>
                <div className="cx-row" style={{ gap: 12, height: 38 }}>
                  <Switch on={hasExpiry} onChange={(v) => { setHasExpiry(v); if (!v) setExpiresAt(''); }} />
                  <span className="cx-muted" style={{ fontSize: 13 }}>{hasExpiry ? t('wizard.autoDeactivates') : t('wizard.neverExpires')}</span>
                </div>
              </Field>
            </div>
            {hasExpiry && (
              <div style={{ maxWidth: 280 }}>
                <Field label={t('wizard.expiryDate')} required error={errors.expiresAt}>
                  <input type="date" className={`g-input ${errors.expiresAt ? 'invalid' : ''}`} value={expiresAt} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExpiresAt(e.target.value)} />
                </Field>
              </div>
            )}
            <InfoBox tone="blue">{t('wizard.createInfo')}</InfoBox>
          </div>
        )}

        {step === 1 && (
          <div style={{ padding: '22px 24px' }}>
            <div className="cx-row cx-wrap" style={{ justifyContent: 'space-between', marginBottom: 18, gap: 10 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--g-text)' }}>{t('wizard.defaultTranslation')}</div>
                <div className="cx-muted" style={{ fontSize: 13, marginTop: 3 }}>{t('wizard.defaultTranslationHint')}</div>
              </div>
              <span className="g-tag g-tag-message"><Icon name="flag" />{t('wizard.defaultLangTag', { lang: langLabel })}</span>
            </div>
            <ConsentTranslationEditor
              lang={lang}
              onLang={setLang}
              title={title}
              onTitle={setTitle}
              content={content}
              onContent={setContent}
              seedKey={seedKey}
              defaultLang={defaultLang}
              onDefaultLang={setDefaultLang}
              onAi={onAi}
              titleInvalid={errors.title}
              contentInvalid={errors.content}
            />
            {shownExtras.length > 0 && (
              <div className="cx-aichips">
                <div className="cx-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}><Icon name="sparkles" style={{ color: 'var(--cx-violet)', marginRight: 6 }} />{t('wizard.aiTranslations')}</span>
                  <span className="cx-muted" style={{ fontSize: 12 }}>{t('wizard.includedOnCreate')}</span>
                </div>
                <div className="cx-row cx-wrap" style={{ gap: 8 }}>
                  {shownExtras.map((x) => (
                    <span key={x.lang} className="g-tag g-tag-draft" style={{ gap: 7, paddingRight: 4 }}>
                      <span style={{ fontSize: 13 }}>{langInfo(x.lang).flag}</span>{langInfo(x.lang).label}
                      <button type="button" style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--g-subtle)', display: 'grid', placeItems: 'center' }} title={t('actions.remove')} onClick={() => setExtras((prev) => prev.filter((y) => y.lang !== x.lang))}>
                        <Icon name="times" style={{ fontSize: 10 }} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="cx-col" style={{ gap: 20, padding: '22px 24px' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--g-text)' }}>{t('wizard.reviewActivate')}</div>
            <div className="cx-grid-2" style={{ gap: 14 }}>
              <ReviewRow label={t('wizard.audience')} value={<AudienceTag audience={audience} />} />
              <ReviewRow label={t('columns.version')} value={<span className="cx-mono" style={{ fontWeight: 700, color: 'var(--g-text)' }}>{versionId}</span>} />
              <ReviewRow label={t('wizard.expiry')} value={hasExpiry && expiresAt ? fmtDate(new Date(expiresAt).toISOString()) : <span className="cx-muted">{t('never')}</span>} />
              <ReviewRow
                label={t('columns.languages')}
                value={
                  <span className="cx-row cx-wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
                    <LangPill lang={lang} isDefault />
                    {shownExtras.map((x) => <LangPill key={x.lang} lang={x.lang} />)}
                  </span>
                }
              />
            </div>
            <div>
              <div className="g-label">{t('wizard.contentPreview')} · <span className="cx-mono">{title}</span></div>
              <div className="g-card g-card-pad">
                <Prose html={content} style={{ maxHeight: 280, overflowY: 'auto' }} />
              </div>
            </div>
            <div className="cx-infobox blue" style={{ alignItems: 'center' }}>
              <Switch on={activateNow} onChange={setActivateNow} />
              <div>
                <strong>{t('wizard.activateImmediately')}</strong>
                <div style={{ fontSize: 13, opacity: 0.85 }}>{activateNow ? t('wizard.activateOn', { audience }) : t('wizard.activateOff')}</div>
              </div>
            </div>
          </div>
        )}

        <div className="g-modal-foot" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="g-btn g-btn-text" onClick={() => (step === 0 ? router.push('/admin/consent') : setStep((s) => s - 1))}>
            <Icon name={step === 0 ? 'times' : 'arrow-left'} />{step === 0 ? t('actions.cancel') : t('actions.back')}
          </button>
          {step < 2 ? (
            <button type="button" className="g-btn g-btn-primary" data-testid="wizard-continue" onClick={next}>
              {t('actions.continue')}<Icon name="arrow-right" />
            </button>
          ) : (
            <button type="button" className="g-btn g-btn-primary" data-testid="wizard-finish" disabled={submitting} onClick={finish}>
              <Icon name={activateNow ? 'check-circle' : 'save'} />{activateNow ? t('wizard.createActivate') : t('wizard.createAgreement')}
            </button>
          )}
        </div>
      </div>

      <AiDialog open={ai.open} mode={ai.mode} ctx={ai.ctx} onClose={() => setAi((s) => ({ ...s, open: false }))} onApply={applyAi} toast={toast} />
      <Toaster toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="cx-row" style={{ justifyContent: 'space-between', padding: '12px 14px', background: 'var(--g-surface-2)', borderRadius: 10, border: '1px solid var(--g-border)' }}>
      <span className="cx-muted" style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      <span>{value}</span>
    </div>
  );
}
