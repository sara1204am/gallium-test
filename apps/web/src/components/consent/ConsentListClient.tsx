'use client';

// Agreement list (/admin/consent). Staff | Subjects tabs, stat tiles, filter
// bar, data table with all states, kebab actions. Ported from screens-list.jsx.
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ConsentAgreement,
  type ConsentAudience,
  bumpAgreement,
  listConsentAgreements,
  setConsentActive,
} from '@/lib/api/consent';
import { fmtDate, langInfo } from './lib';
import {
  ConfirmDialog,
  EmptyState,
  Icon,
  Menu,
  Stat,
  StatusTag,
  TableSkeleton,
  Toaster,
  useConfirm,
  useToasts,
} from './ui';

export function ConsentListClient({ initialAudience = 'staff' }: { initialAudience?: ConsentAudience }) {
  const t = useTranslations('consent');
  const router = useRouter();
  const qc = useQueryClient();
  const { toasts, toast, dismiss } = useToasts();
  const { state: confirmState, confirm, close } = useConfirm();

  const [audience, setAudience] = useState<ConsentAudience>(initialAudience);
  const [search, setSearch] = useState('');

  const { data: all, isLoading } = useQuery<ConsentAgreement[]>({
    queryKey: ['consent-agreements'],
    queryFn: () => listConsentAgreements(),
  });

  const counts = useMemo(
    () => ({
      staff: (all ?? []).filter((a) => a.audience === 'staff').length,
      subject: (all ?? []).filter((a) => a.audience === 'subject').length,
    }),
    [all],
  );

  const rows = useMemo(
    () =>
      (all ?? [])
        .filter((a) => a.audience === audience)
        .filter((a) => !search || a.versionId.toLowerCase().includes(search.toLowerCase())),
    [all, audience, search],
  );

  const activeAg = (all ?? []).find((a) => a.audience === audience && a.isActive);
  const totalAcc = (all ?? [])
    .filter((a) => a.audience === audience)
    .reduce((s, a) => s + a._count.acceptances, 0);

  const activate = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => setConsentActive(id, isActive),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['consent-agreements'] });
      toast('success', v.isActive ? t('toast.activated') : t('toast.deactivated'));
    },
    onError: () => toast('error', t('toast.actionFailed')),
  });

  const bump = useMutation({
    mutationFn: (id: string) => bumpAgreement(id),
    onSuccess: (child) => {
      void qc.invalidateQueries({ queryKey: ['consent-agreements'] });
      toast('success', t('toast.versionCreated'));
      router.push(`/admin/consent/${child.id}`);
    },
    onError: () => toast('error', t('toast.actionFailed')),
  });

  function toggleActive(a: ConsentAgreement) {
    if (!a.isActive && a.translations.length === 0) {
      toast('error', t('toast.cannotActivate'), t('toast.cannotActivateMsg'));
      return;
    }
    if (a.isActive) {
      confirm({
        tone: 'warn',
        icon: 'times-circle',
        title: t('confirm.deactivateTitle', { version: a.versionId }),
        message: t('confirm.deactivateMsg', { audience: a.audience }),
        confirmLabel: t('actions.deactivate'),
        onConfirm: () => activate.mutate({ id: a.id, isActive: false }),
      });
    } else {
      confirm({
        tone: 'primary',
        icon: 'check-circle',
        title: t('confirm.activateTitle', { version: a.versionId }),
        message: t('confirm.activateMsg', { audience: a.audience }),
        confirmLabel: t('actions.activate'),
        confirmIcon: 'check',
        onConfirm: () => activate.mutate({ id: a.id, isActive: true }),
      });
    }
  }

  return (
    <div className="cx">
      <div className="cx-grid-3" style={{ marginBottom: 22 }}>
        <Stat
          label={t('stats.activeAgreement')}
          value={activeAg ? activeAg.versionId : '—'}
          foot={activeAg ? (activeAg.expiresAt ? t('stats.expires', { date: fmtDate(activeAg.expiresAt) }) : t('stats.neverExpires')) : t('stats.noneActive')}
          footIcon={activeAg ? 'circle-fill' : 'exclamation-triangle'}
          footTone={activeAg ? 'green' : 'amber'}
        />
        <Stat label={t('stats.totalVersions')} value={counts[audience]} foot={t('stats.acrossChain')} footIcon="history" />
        <Stat label={t('stats.recordedAcceptances')} value={totalAcc} foot={t('stats.allVersions')} footIcon="check" footTone="primary" />
      </div>

      <div className="g-card">
        <div className="cx-tabs">
          <button type="button" className={`cx-tab ${audience === 'staff' ? 'active' : ''}`} onClick={() => setAudience('staff')}>
            <Icon name="users" />
            {t('audience.staff')} <span className="cx-count">{counts.staff}</span>
          </button>
          <button type="button" className={`cx-tab ${audience === 'subject' ? 'active' : ''}`} onClick={() => setAudience('subject')}>
            <Icon name="user" />
            {t('audience.subjects')} <span className="cx-count">{counts.subject}</span>
          </button>
        </div>

        <div className="cx-filterbar">
          <div className="g-field" style={{ width: 280, maxWidth: '60%' }}>
            <span className="g-input-icon"><Icon name="search" /></span>
            <input className="g-input g-input-search" placeholder={t('list.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="consent-search" />
          </div>
          <span className="cx-spacer" />
          <button type="button" className="g-btn g-btn-sm g-btn-primary" data-testid="consent-new-btn" onClick={() => router.push(`/admin/consent/new?audience=${audience}`)}>
            <Icon name="plus" />{t('actions.new')}
          </button>
        </div>

        {isLoading ? (
          <div style={{ padding: '4px 0' }}>
            <TableSkeleton cols={6} rows={4} />
          </div>
        ) : rows.length === 0 ? (
          search ? (
            <EmptyState
              icon="search"
              title={t('list.emptySearchTitle')}
              sub={t('list.emptySearchSub', { audience, query: search })}
              action={<button type="button" className="g-btn g-btn-sm g-btn-secondary" onClick={() => setSearch('')}>{t('actions.clearSearch')}</button>}
            />
          ) : (
            <EmptyState
              icon="check-circle"
              title={t('list.emptyTitle', { audience })}
              sub={t('list.emptySub', { audience })}
              action={<button type="button" className="g-btn g-btn-primary" onClick={() => router.push(`/admin/consent/new?audience=${audience}`)}><Icon name="plus" />{t('actions.newAgreement')}</button>}
            />
          )
        ) : (
          <div className="g-table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="g-table" data-testid="consent-list">
              <thead>
                <tr>
                  <th>{t('columns.version')}</th>
                  <th>{t('columns.languages')}</th>
                  <th>{t('columns.acceptances')}</th>
                  <th>{t('columns.status')}</th>
                  <th>{t('columns.expires')}</th>
                  <th>{t('columns.created')}</th>
                  <th style={{ textAlign: 'right' }}>{t('columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const expired = !a.isActive && !!a.expiresAt && new Date(a.expiresAt) < new Date();
                  return (
                    <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/admin/consent/${a.id}`)}>
                      <td>
                        <span className="cx-row" style={{ gap: 9 }}>
                          <span className="cx-mono" style={{ fontWeight: 700, color: 'var(--g-text)' }}>{a.versionId}</span>
                          {a.parentId && <Icon name="link" style={{ fontSize: 11, color: 'var(--g-subtle)' }} />}
                        </span>
                      </td>
                      <td>
                        {a.translations.length === 0 ? (
                          <span className="cx-muted">{t('list.noLangs')}</span>
                        ) : (
                          <span className="cx-row" style={{ gap: 8 }}>
                            <span style={{ fontSize: 15 }}>{a.translations.slice(0, 3).map((tr) => langInfo(tr.lang).flag).join(' ')}</span>
                            <span className="cx-muted">{t('list.langCount', { count: a.translations.length })}</span>
                          </span>
                        )}
                      </td>
                      <td><strong style={{ color: 'var(--g-text)' }}>{a._count.acceptances}</strong></td>
                      <td data-testid={`consent-status-${a.versionId}`}><StatusTag ag={a} /></td>
                      <td>
                        {a.expiresAt ? (
                          <span className="cx-row" style={{ gap: 8, color: expired ? 'var(--g-warn)' : undefined }}>
                            <Icon name="clock" style={{ fontSize: 11 }} />{fmtDate(a.expiresAt)}
                          </span>
                        ) : (
                          <span className="cx-muted">{t('never')}</span>
                        )}
                      </td>
                      <td>
                        <div>{fmtDate(a.createdAt)}</div>
                        <div className="cx-muted" style={{ fontSize: 12 }}>{[a.createdBy.firstName, a.createdBy.lastName].filter(Boolean).join(' ')}</div>
                      </td>
                      {/* biome-ignore lint/a11y/useKeyWithClickEvents: row-level navigation handles keyboard; this cell only stops propagation */}
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="cx-row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="g-btn g-btn-sm g-btn-text" onClick={() => router.push(`/admin/consent/${a.id}`)}>
                            {t('actions.manage')}<Icon name="arrow-right" />
                          </button>
                          <Menu
                            items={[
                              { icon: a.isActive ? 'times-circle' : 'check-circle', label: a.isActive ? t('actions.deactivate') : t('actions.activate'), onClick: () => toggleActive(a) },
                              { icon: 'clone', label: t('actions.bumpVersion'), onClick: () => bump.mutate(a.id) },
                              { sep: true },
                              { icon: 'download', label: t('actions.exportAcceptances'), onClick: () => router.push(`/admin/consent/${a.id}`) },
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!isLoading && rows.length > 0 && (
        <div className="cx-row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <span className="cx-muted" style={{ fontSize: 13 }}>{t('list.agreementCount', { count: rows.length })}</span>
          <span className="cx-muted" style={{ fontSize: 13 }}>{t('list.sortNote')}</span>
        </div>
      )}

      <ConfirmDialog state={confirmState} close={close} />
      <Toaster toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
