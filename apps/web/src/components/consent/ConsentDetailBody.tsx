'use client';

// Agreement detail (/admin/consent/[id]). Tabs: Translations · Acceptances ·
// Pending. Version chain, bump, activate guard, CSV export, inline AI. Ported
// from screens-detail.jsx, wired to the real endpoints.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ConsentAcceptance,
  type ConsentAgreement,
  type ConsentTranslation,
  type SubjectType,
  bumpAgreement,
  deleteTranslation,
  exportAcceptancesCSV,
  getConsentAgreement,
  listAcceptances,
  listPending,
  setConsentActive,
  setDefaultTranslation,
  upsertTranslation,
} from '@/lib/api/consent';
import { fmtDate, fmtDateTime, htmlTextLength, langInfo } from './lib';
import { AiDialog, type AiApplyResult } from './AiDialog';
import { ConsentTranslationEditor, type AiAction, type AiContext } from './ConsentTranslationEditor';
import {
  AudienceTag,
  ConfirmDialog,
  EmptyState,
  Icon,
  InfoBox,
  LangPill,
  Menu,
  Prose,
  StatusTag,
  Tag,
  Toaster,
  VersionChain,
  useConfirm,
  useToasts,
} from './ui';

type Tab = 'translations' | 'acceptances' | 'pending';

export function ConsentDetailBody({ id }: { id: string }) {
  const t = useTranslations('consent');
  const router = useRouter();
  const qc = useQueryClient();
  const { toasts, toast, dismiss } = useToasts();
  const { state: confirmState, confirm, close } = useConfirm();
  const [tab, setTab] = useState<Tab>('translations');

  const { data: a, isLoading } = useQuery<ConsentAgreement>({
    queryKey: ['consent', id],
    queryFn: () => getConsentAgreement(id),
  });

  const activate = useMutation({
    mutationFn: (isActive: boolean) => setConsentActive(id, isActive),
    onSuccess: (_d, isActive) => {
      void qc.invalidateQueries({ queryKey: ['consent', id] });
      void qc.invalidateQueries({ queryKey: ['consent-agreements'] });
      toast('success', isActive ? t('toast.activated') : t('toast.deactivated'));
    },
    onError: () => toast('error', t('toast.actionFailed')),
  });
  const bump = useMutation({
    mutationFn: () => bumpAgreement(id),
    onSuccess: (child) => {
      void qc.invalidateQueries({ queryKey: ['consent-agreements'] });
      toast('success', t('toast.versionCreated'));
      router.push(`/admin/consent/${child.id}`);
    },
    onError: () => toast('error', t('toast.actionFailed')),
  });

  if (isLoading || !a) {
    return <div className="cx" style={{ padding: 24 }}><div className="cx-skel" style={{ height: 28, width: 240 }} /></div>;
  }

  const expired = !a.isActive && !!a.expiresAt && new Date(a.expiresAt) < new Date();
  const chain = [a.parent?.versionId, a.versionId, ...a.children.map((c) => c.versionId)].filter(
    (v): v is string => !!v,
  );

  function toggleActive() {
    if (!a) return;
    if (!a.isActive && a.translations.length === 0) {
      toast('error', t('toast.cannotActivate'), t('toast.cannotActivateMsg'));
      return;
    }
    if (a.isActive) {
      confirm({
        tone: 'warn', icon: 'times-circle',
        title: t('confirm.deactivateTitle', { version: a.versionId }),
        message: t('confirm.deactivateMsg', { audience: a.audience }),
        confirmLabel: t('actions.deactivate'),
        onConfirm: () => activate.mutate(false),
      });
    } else {
      confirm({
        tone: 'primary', icon: 'check-circle',
        title: t('confirm.activateTitle', { version: a.versionId }),
        message: t('confirm.activateMsg', { audience: a.audience }),
        confirmLabel: t('actions.activate'), confirmIcon: 'check',
        onConfirm: () => activate.mutate(true),
      });
    }
  }

  return (
    <div className="cx">
      <p className="g-breadcrumb" style={{ marginBottom: 10 }}>
        <Link href="/">Gallium</Link> / <Link href="/admin/consent">{t('breadcrumb')}</Link> /{' '}
        <span className="cx-mono">{a.versionId}</span>
      </p>
      {/* header */}
      <div className="g-page-head" style={{ marginBottom: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div className="cx-row cx-wrap" style={{ gap: 12 }}>
            <h1 className="g-page-title cx-mono" style={{ fontSize: 25 }}>{a.versionId}</h1>
            <AudienceTag audience={a.audience} />
            <StatusTag ag={a} />
          </div>
          <p className="g-page-sub">{t('detail.createdBy', { date: fmtDate(a.createdAt), name: [a.createdBy.firstName, a.createdBy.lastName].filter(Boolean).join(' ') })}</p>
        </div>
        <div className="cx-row cx-wrap" style={{ gap: 8 }}>
          <button type="button" className="g-btn g-btn-secondary" data-testid="detail-bump" onClick={() => bump.mutate()}>
            <Icon name="clone" />{t('actions.bumpVersion')}
          </button>
          {a.isActive ? (
            <button type="button" className="g-btn g-btn-secondary" data-testid="detail-activate" onClick={toggleActive}>
              <Icon name="times-circle" />{t('actions.deactivate')}
            </button>
          ) : (
            <button type="button" className="g-btn g-btn-primary" data-testid="detail-activate" disabled={a.translations.length === 0} onClick={toggleActive}>
              <Icon name="check-circle" />{t('actions.activate')}
            </button>
          )}
          <Menu
            items={[
              { icon: 'download', label: t('actions.exportAcceptances'), onClick: () => setTab('acceptances') },
              { icon: 'eye', label: t('actions.previewSubject'), onClick: () => toast('info', t('detail.previewTitle'), t('detail.previewMsg')) },
            ]}
          />
        </div>
      </div>

      {/* version chain + metrics */}
      <div className="g-card" style={{ padding: '22px 24px', marginBottom: 18, display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="cx-col" style={{ gap: 10 }}>
          <span className="cx-stat-label">{t('detail.versionChain')}</span>
          <VersionChain chain={chain} current={a.versionId} />
        </div>
        <div className="cx-row" style={{ gap: 26, flexWrap: 'wrap' }}>
          <div className="cx-col"><span className="cx-stat-label">{t('columns.acceptances')}</span><span className="cx-stat-val" style={{ fontSize: 22 }}>{a._count.acceptances}</span></div>
          <div className="cx-col"><span className="cx-stat-label">{t('columns.languages')}</span><span className="cx-stat-val" style={{ fontSize: 22 }}>{a.translations.length}</span></div>
          <div className="cx-col">
            <span className="cx-stat-label">{t('wizard.expiry')}</span>
            <span className="cx-row" style={{ gap: 8, marginTop: 6, fontWeight: 700, color: expired ? 'var(--g-warn)' : 'var(--g-text)' }}>
              {a.expiresAt ? <><Icon name="clock" style={{ fontSize: 13 }} />{fmtDate(a.expiresAt)}</> : <span className="cx-muted" style={{ fontWeight: 600 }}>{t('never')}</span>}
            </span>
          </div>
        </div>
      </div>

      {/* tabs */}
      <div className="g-card">
        <div className="cx-tabs">
          <button type="button" className={`cx-tab ${tab === 'translations' ? 'active' : ''}`} onClick={() => setTab('translations')}>
            <Icon name="language" />{t('detail.tabTranslations')} <span className="cx-count">{a.translations.length}</span>
          </button>
          <button type="button" className={`cx-tab ${tab === 'acceptances' ? 'active' : ''}`} onClick={() => setTab('acceptances')}>
            <Icon name="check-square" />{t('detail.tabAcceptances')} <span className="cx-count">{a._count.acceptances}</span>
          </button>
          <button type="button" className={`cx-tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')}>
            <Icon name="hourglass" />{t('detail.tabPending')}
          </button>
        </div>

        {tab === 'translations' && <TranslationsTab a={a} toast={toast} confirm={confirm} />}
        {tab === 'acceptances' && <AcceptancesTab id={id} versionId={a.versionId} toast={toast} />}
        {tab === 'pending' && <PendingTab a={a} />}
      </div>

      <ConfirmDialog state={confirmState} close={close} />
      <Toaster toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

/* ── Translations tab ── */
function TranslationsTab({
  a,
  toast,
  confirm,
}: {
  a: ConsentAgreement;
  toast: ReturnType<typeof useToasts>['toast'];
  confirm: ReturnType<typeof useConfirm>['confirm'];
}) {
  const t = useTranslations('consent');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<null | 'new' | string>(null);
  const [draft, setDraft] = useState<{ lang: string; title: string; content: string; defaultLang: boolean } | null>(null);
  const [seedKey, setSeedKey] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ai, setAi] = useState<{ open: boolean; mode: AiAction | null; ctx: AiContext }>({ open: false, mode: null, ctx: {} });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['consent', a.id] });

  const save = useMutation({
    mutationFn: (d: { lang: string; defaultLang: boolean; title: string; content: string }) => upsertTranslation(a.id, d),
    onSuccess: () => { void invalidate(); toast('success', editing === 'new' ? t('toast.translationAdded') : t('toast.translationSaved')); setEditing(null); setDraft(null); },
    onError: () => toast('error', t('toast.actionFailed')),
  });
  const makeDefault = useMutation({
    mutationFn: (translationId: string) => setDefaultTranslation(a.id, translationId),
    onSuccess: () => { void invalidate(); toast('success', t('toast.defaultUpdated')); },
  });
  const del = useMutation({
    mutationFn: (translationId: string) => deleteTranslation(a.id, translationId),
    onSuccess: () => { void invalidate(); toast('success', t('toast.translationDeleted')); },
  });

  function pickFreeLang(): string {
    const used = new Set(a.translations.map((x) => x.lang));
    return ['en', 'es', 'fr', 'de', 'pt', 'it'].find((l) => !used.has(l)) ?? 'en';
  }
  function startNew() {
    setDraft({ lang: pickFreeLang(), title: '', content: '', defaultLang: a.translations.length === 0 });
    setEditing('new'); setErrors({}); setSeedKey((k) => k + 1);
  }
  function startEdit(tr: ConsentTranslation) {
    setDraft({ lang: tr.lang, title: tr.title, content: tr.content, defaultLang: tr.defaultLang });
    setEditing(tr.id); setErrors({}); setSeedKey((k) => k + 1);
  }
  function onAi(action: AiAction, ctx: AiContext) {
    setAi({ open: true, mode: action, ctx });
  }
  function applyAi(result: AiApplyResult) {
    if (!draft) {
      if (result.kind === 'translate') {
        Promise.all(result.translations.map((tr) => upsertTranslation(a.id, { lang: tr.lang, defaultLang: false, title: tr.title, content: tr.content })))
          .then(() => { void invalidate(); toast('success', t('toast.translationAdded')); })
          .catch(() => toast('error', t('toast.actionFailed')));
      }
      return;
    }
    if (result.kind === 'draft') { setDraft({ ...draft, title: result.title, content: result.content }); setSeedKey((k) => k + 1); }
    else if (result.kind === 'improve') { setDraft({ ...draft, content: result.content }); setSeedKey((k) => k + 1); }
    else if (result.kind === 'translate') {
      Promise.all(result.translations.filter((tr) => tr.lang !== draft.lang).map((tr) => upsertTranslation(a.id, { lang: tr.lang, defaultLang: false, title: tr.title, content: tr.content })))
        .then(() => { void invalidate(); toast('success', t('toast.translationAdded')); })
        .catch(() => toast('error', t('toast.actionFailed')));
    }
  }
  function doSave() {
    if (!draft) return;
    const e: Record<string, string> = {};
    if (!draft.title.trim()) e.title = t('wizard.errTitleRequired');
    if (htmlTextLength(draft.content) < 5) e.content = t('wizard.errContentRequired');
    if (editing === 'new' && a.translations.some((x) => x.lang === draft.lang)) e.lang = t('toast.duplicateLangMsg');
    setErrors(e);
    if (Object.keys(e).length) { if (e.lang) toast('error', t('toast.duplicateLang'), e.lang); return; }
    save.mutate({ lang: draft.lang, defaultLang: draft.defaultLang, title: draft.title.trim(), content: draft.content });
  }

  if (editing && draft) {
    return (
      <div style={{ padding: '22px 24px' }}>
        <div className="cx-row" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--g-text)' }}>{editing === 'new' ? t('detail.addTranslation') : t('detail.editTranslation')}</div>
          <button type="button" className="g-btn g-btn-text" onClick={() => { setEditing(null); setDraft(null); }}><Icon name="arrow-left" />{t('detail.backToList')}</button>
        </div>
        <ConsentTranslationEditor
          lang={draft.lang} onLang={(v) => setDraft({ ...draft, lang: v })}
          title={draft.title} onTitle={(v) => setDraft({ ...draft, title: v })}
          content={draft.content} onContent={(v) => setDraft({ ...draft, content: v })} seedKey={seedKey}
          defaultLang={draft.defaultLang} onDefaultLang={(v) => setDraft({ ...draft, defaultLang: v })}
          onAi={onAi} titleInvalid={errors.title} contentInvalid={errors.content}
        />
        <div className="g-modal-foot" style={{ marginTop: 18, background: 'none', borderTop: 'none', padding: 0, justifyContent: 'flex-end' }}>
          <button type="button" className="g-btn g-btn-secondary" onClick={() => { setEditing(null); setDraft(null); }}>{t('actions.cancel')}</button>
          <button type="button" className="g-btn g-btn-primary" disabled={save.isPending} onClick={doSave}><Icon name="save" />{t('detail.saveTranslation')}</button>
        </div>
        <AiDialog open={ai.open} mode={ai.mode} ctx={ai.ctx} onClose={() => setAi((s) => ({ ...s, open: false }))} onApply={applyAi} toast={toast} />
      </div>
    );
  }

  return (
    <div>
      <div className="cx-filterbar" style={{ justifyContent: 'space-between' }}>
        <span className="cx-muted" style={{ fontSize: 13 }}>{t('detail.translationsToolbar', { count: a.translations.length })}</span>
        <button type="button" className="g-btn g-btn-sm g-btn-primary" onClick={startNew}><Icon name="plus" />{t('detail.addTranslation')}</button>
      </div>
      {a.translations.length === 0 ? (
        <EmptyState icon="language" title={t('detail.noTranslationsTitle')} sub={t('detail.noTranslationsSub')} action={<button type="button" className="g-btn g-btn-primary" onClick={startNew}><Icon name="plus" />{t('detail.addTranslation')}</button>} />
      ) : (
        <div className="cx-col" style={{ gap: 12, padding: '16px 24px' }}>
          {a.translations.map((tr) => (
            <div className="g-card" key={tr.id} style={{ padding: 16 }}>
              <div className="cx-row cx-wrap" style={{ justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                <div className="cx-row cx-wrap" style={{ gap: 8 }}>
                  <LangPill lang={tr.lang} isDefault={tr.defaultLang} />
                  <span style={{ fontWeight: 700, color: 'var(--g-text)' }}>{tr.title}</span>
                </div>
                <div className="cx-row" style={{ gap: 8 }}>
                  <button type="button" className="g-btn g-btn-sm g-btn-secondary" onClick={() => onAi('translate', { lang: tr.lang, content: tr.content, title: tr.title })}><Icon name="language" />{t('ai.translate')}</button>
                  <button type="button" className="g-btn g-btn-sm g-btn-secondary" onClick={() => startEdit(tr)}><Icon name="pencil" />{t('actions.edit')}</button>
                  <Menu items={[
                    { icon: 'shield', label: t('ai.audit'), onClick: () => onAi('audit', { content: tr.content, title: tr.title }) },
                    { icon: 'star', label: t('detail.makeDefault'), onClick: () => makeDefault.mutate(tr.id) },
                    { sep: true },
                    { icon: 'trash', label: t('actions.delete'), danger: true, onClick: () => confirm({ tone: 'danger', icon: 'trash', title: t('confirm.deleteTranslationTitle', { lang: langInfo(tr.lang).label }), message: t('confirm.deleteTranslationMsg'), confirmLabel: t('detail.deleteTranslation'), onConfirm: () => del.mutate(tr.id) }) },
                  ]} />
                </div>
              </div>
              <Prose html={tr.content} className="cx-prose-fade" style={{ fontSize: 13 }} />
            </div>
          ))}
        </div>
      )}
      <AiDialog open={ai.open} mode={ai.mode} ctx={ai.ctx} onClose={() => setAi((s) => ({ ...s, open: false }))} onApply={applyAi} toast={toast} />
    </div>
  );
}

/* ── Acceptances tab ── */
const PER_PAGE = 8;
function AcceptancesTab({ id, versionId, toast }: { id: string; versionId: string; toast: ReturnType<typeof useToasts>['toast'] }) {
  const t = useTranslations('consent');
  const [subjectType, setSubjectType] = useState<'all' | SubjectType>('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [stack, setStack] = useState<Array<string | undefined>>([]);

  const filters = useMemo(
    () => ({
      subjectType: subjectType === 'all' ? undefined : subjectType,
      search: search || undefined,
      dateFrom: from ? new Date(from).toISOString() : undefined,
      dateTo: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
    }),
    [subjectType, search, from, to],
  );
  const hasFilter = subjectType !== 'all' || !!search || !!from || !!to;

  const { data } = useQuery<{ rows: ConsentAcceptance[]; nextCursor: string | null }>({
    queryKey: ['consent-acceptances', id, filters, cursor],
    queryFn: () => listAcceptances(id, { ...filters, cursor, limit: PER_PAGE }),
  });
  const rows = data?.rows ?? [];

  function resetPaging() {
    setCursor(undefined);
    setStack([]);
  }
  function clearFilters() {
    setSubjectType('all'); setSearch(''); setFrom(''); setTo(''); resetPaging();
  }
  async function doExport() {
    try {
      const blob = await exportAcceptancesCSV(id, filters);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${versionId}-acceptances.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast('success', t('toast.exportReady'));
    } catch {
      toast('error', t('toast.actionFailed'));
    }
  }

  return (
    <div>
      <div className="cx-filterbar">
        <div className="g-field" style={{ width: 220 }}>
          <span className="g-input-icon"><Icon name="search" /></span>
          <input className="g-input g-input-search" placeholder={t('acceptances.searchPlaceholder')} value={search} onChange={(e) => { setSearch(e.target.value); resetPaging(); }} />
        </div>
        <div className="g-select-wrap">
          <select className="g-select" value={subjectType} onChange={(e) => { setSubjectType(e.target.value as 'all' | SubjectType); resetPaging(); }}>
            <option value="all">{t('acceptances.allSubjects')}</option>
            <option value="user">{t('acceptances.staffUser')}</option>
            <option value="beneficiary">{t('acceptances.beneficiary')}</option>
          </select>
          <span className="chev"><Icon name="chevron-down" /></span>
        </div>
        <input type="date" className="g-input" style={{ width: 150 }} value={from} onChange={(e) => { setFrom(e.target.value); resetPaging(); }} aria-label={t('acceptances.from')} />
        <input type="date" className="g-input" style={{ width: 150 }} value={to} onChange={(e) => { setTo(e.target.value); resetPaging(); }} aria-label={t('acceptances.to')} />
        {hasFilter && <button type="button" className="g-btn g-btn-sm g-btn-text" onClick={clearFilters}><Icon name="filter-slash" />{t('actions.clear')}</button>}
        <span className="cx-spacer" />
        <button type="button" className="g-btn g-btn-sm g-btn-secondary" data-testid="acceptances-export" disabled={rows.length === 0} onClick={doExport}><Icon name="download" />{t('actions.exportCSV')}</button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="check-square"
          title={hasFilter ? t('acceptances.emptyFilteredTitle') : t('acceptances.emptyTitle')}
          sub={hasFilter ? t('acceptances.emptyFilteredSub') : t('acceptances.emptySub')}
          action={hasFilter ? <button type="button" className="g-btn g-btn-sm g-btn-secondary" onClick={clearFilters}>{t('actions.clearFilters')}</button> : undefined}
        />
      ) : (
        <>
          <div className="g-table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="g-table" data-testid="acceptances-table">
              <thead><tr><th>{t('acceptances.subject')}</th><th>{t('acceptances.type')}</th><th>{t('columns.languages')}</th><th>{t('acceptances.accepted')}</th><th>{t('acceptances.ip')}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--g-text)' }}>{r.name}</div>
                      <div className="cx-muted cx-mono" style={{ fontSize: 12 }}>{r.subjectId.slice(0, 18)}…</div>
                    </td>
                    <td>{r.subjectType === 'user' ? <Tag tone="message" icon="users">{t('audience.staff')}</Tag> : <Tag tone="violet" icon="user">{t('acceptances.beneficiary')}</Tag>}</td>
                    <td><span className="cx-row" style={{ gap: 8 }}><span style={{ fontSize: 14 }}>{langInfo(r.lang).flag}</span><span style={{ fontSize: 13 }}>{langInfo(r.lang).label}</span></span></td>
                    <td>{fmtDateTime(r.acceptedAt)}</td>
                    <td className="cx-mono" style={{ fontSize: 13 }}>{r.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cx-row" style={{ justifyContent: 'space-between', padding: '14px 16px' }}>
            <span className="cx-muted" style={{ fontSize: 13 }}>{t('acceptances.count', { count: rows.length })}{hasFilter ? ` ${t('acceptances.filtered')}` : ''}</span>
            <div className="cx-row" style={{ gap: 8 }}>
              <button type="button" className="g-btn g-btn-sm g-btn-secondary" disabled={stack.length === 0} onClick={() => { const next = [...stack]; const prev = next.pop(); setStack(next); setCursor(prev); }}><Icon name="chevron-left" /></button>
              <button type="button" className="g-btn g-btn-sm g-btn-secondary" disabled={!data?.nextCursor} onClick={() => { setStack((s) => [...s, cursor]); setCursor(data?.nextCursor ?? undefined); }}><Icon name="chevron-right" /></button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ── Pending tab ── */
function PendingTab({ a }: { a: ConsentAgreement }) {
  const t = useTranslations('consent');
  const { data: pending } = useQuery({
    queryKey: ['consent-pending', a.id],
    queryFn: () => listPending(a.id),
    enabled: a.isActive,
  });

  if (!a.isActive) {
    return (
      <div style={{ padding: '20px 24px' }}>
        <InfoBox tone="amber">{t('pending.inactiveInfo')}</InfoBox>
      </div>
    );
  }
  if (!pending || pending.length === 0) {
    return <EmptyState icon="verified" title={t('pending.upToDateTitle')} sub={t('pending.upToDateSub', { audience: a.audience })} />;
  }
  const isStaff = a.audience === 'staff';
  return (
    <div>
      <div className="cx-filterbar" style={{ justifyContent: 'space-between' }}>
        <span className="cx-muted" style={{ fontSize: 13 }}>{t('pending.toolbar', { count: pending.length, audience: a.audience, version: a.versionId })}</span>
        <span className="cx-muted" style={{ fontSize: 12 }}><Icon name="info-circle" style={{ marginRight: 5 }} />{t('pending.note')}</span>
      </div>
      <div className="g-table-wrap" style={{ border: 'none', borderRadius: 0 }}>
        <table className="g-table" data-testid="pending-table">
          <thead><tr><th>{isStaff ? t('pending.staffMember') : t('pending.beneficiary')}</th><th>{isStaff ? t('pending.role') : t('pending.office')}</th><th>{isStaff ? t('pending.email') : t('pending.id')}</th><th style={{ textAlign: 'right' }}>{t('columns.status')}</th></tr></thead>
          <tbody>
            {pending.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="cx-row" style={{ gap: 8 }}>
                    <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--g-primary-soft)', color: 'var(--g-primary)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700 }}>
                      {p.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--g-text)' }}>{p.name}</span>
                  </div>
                </td>
                <td>{isStaff ? <Tag tone="draft">{p.role ?? '—'}</Tag> : (p.office ?? '—')}</td>
                <td className="cx-muted cx-mono" style={{ fontSize: 13 }}>{isStaff ? (p.email ?? '—') : `${p.id.slice(0, 14)}…`}</td>
                <td style={{ textAlign: 'right' }}><Tag tone="warning" icon="hourglass">{t('status.pending')}</Tag></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
