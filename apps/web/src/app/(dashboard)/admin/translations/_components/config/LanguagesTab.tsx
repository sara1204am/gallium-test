'use client';

/**
 * Languages panel (Config → Languages) — redesigned to the prototype
 * `LanguagesTab` (config.jsx lines 25–74): a bordered card with an "Active
 * languages" table (flag tile + name + mono code · keys/total · CoverageBar ·
 * Base chip · edit/lock action) followed by a "Coverage by namespace"
 * accordion, plus the add/edit `LanguageModal`.
 *
 * All data flow, props, API calls (POST/PATCH/DELETE languages), `useTranslations`
 * keys, data-testid and ARIA are carried over verbatim from the previous
 * standalone Languages client — only the presentation changed.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { AppDialog } from '@/components/ui/AppDialog';
import { Flag } from '@/components/Flag';
import { InputText } from 'primereact/inputtext';
import { InputSwitch } from 'primereact/inputswitch';
import { useRouter } from 'next/navigation';
import { addLanguage, deleteLanguage, patchLanguage } from '@/lib/api/translations';
import { Btn, CoverageBar, Icon } from '../ui';
import { EmptyState } from '../empty-states/EmptyState';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

interface LangRow {
  id: string;
  code: string;
  name: string;
  flag: string | null;
  isBase: boolean;
  isActive: boolean;
  coverage: number;
  total: number;
  complete: number;
  draft: number;
}

interface NamespaceRow {
  namespace: string;
  total: number;
  perLanguage: Array<{ code: string; name: string; coverage: number }>;
}

export interface LanguagesTabProps {
  initialCoverage: LangRow[];
  namespaceCoverage: NamespaceRow[];
}

/** Accent BASE chip — never a status/draft tag. */
function BaseBadge({ label }: { label: string }) {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        color: 'var(--tm-accent)',
        background: 'var(--tm-accent-light)',
        padding: '1px 6px',
        borderRadius: 3,
        letterSpacing: '0.04em',
      }}
    >
      {label}
    </span>
  );
}

export function LanguagesTab({ initialCoverage, namespaceCoverage }: LanguagesTabProps) {
  const router = useRouter();
  const t = useTranslations('translationManager.languages');
  const toastRef = useTranslationsToast();
  const [langs, setLangs] = useState<LangRow[]>(initialCoverage);
  const [addOpen, setAddOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newFlag, setNewFlag] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<LangRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = () => router.refresh();

  const onToggleActive = async (id: string, isActive: boolean) => {
    try {
      await patchLanguage(id, { isActive });
      setLangs((rows) => rows.map((r) => (r.id === id ? { ...r, isActive } : r)));
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.error'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    }
  };

  const onConfirmDelete = async () => {
    if (!pendingDelete || pendingDelete.isBase) return;
    setDeleting(true);
    try {
      await deleteLanguage(pendingDelete.id);
      setLangs((rows) => rows.filter((r) => r.id !== pendingDelete.id));
      toastRef.current?.show({
        severity: 'info',
        summary: t('toast.deleted'),
        detail: pendingDelete.name,
        life: 2500,
      });
      setPendingDelete(null);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.deleteFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setDeleting(false);
    }
  };

  const onAdd = async () => {
    setBusy(true);
    try {
      await addLanguage({ code: newCode.toLowerCase(), name: newName, flag: newFlag || null });
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.added'),
        detail: newName,
        life: 2500,
      });
      setAddOpen(false);
      setNewCode('');
      setNewName('');
      setNewFlag('');
      refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.addFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="tm-languages-panel">
      <header
        className="tm-page-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
            {t('title')}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--tm-text-2)' }}>
            {t('subtitle')}
          </p>
        </div>
        <Btn variant="primary" icon="plus" onClick={() => setAddOpen(true)}>
          {t('addLanguage')}
        </Btn>
      </header>

      {langs.length === 0 ? (
        <EmptyState
          icon="globe"
          title={t('empty.title')}
          message={t('empty.message')}
          action={
            <Btn variant="primary" icon="plus" onClick={() => setAddOpen(true)}>
              {t('addLanguage')}
            </Btn>
          }
        />
      ) : (
        <div
          style={{
            border: '1px solid var(--tm-border)',
            borderRadius: 11,
            overflow: 'hidden',
          }}
        >
          {/* Desktop table */}
          <div className="tm-table-desktop tm-hscroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
              <thead style={{ background: 'var(--tm-surface-2)' }}>
                <tr>
                  <Th>{t('col.language')}</Th>
                  <Th>{t('col.keys')}</Th>
                  <Th>{t('col.coverage')}</Th>
                  <Th>{t('col.base')}</Th>
                  <Th aria-label={t('col.actions')}> </Th>
                </tr>
              </thead>
              <tbody>
                {langs.map((l) => (
                  <tr key={l.id} style={{ borderTop: '1px solid var(--tm-border-light)' }}>
                    <Td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        <span
                          aria-hidden
                          style={{
                            width: 30,
                            height: 22,
                            borderRadius: 4,
                            background: 'var(--tm-surface-2)',
                            border: '1px solid var(--tm-border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--tm-text-2)',
                            flexShrink: 0,
                          }}
                        >
                          <Flag code={l.code} height={16} title={l.name} />
                        </span>
                        <span style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{l.name}</span>
                            {l.isBase && <BaseBadge label={t('base')} />}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--tm-mono)',
                              fontSize: 11,
                              color: 'var(--tm-text-3)',
                            }}
                          >
                            {l.code}
                          </span>
                        </span>
                      </span>
                    </Td>
                    <Td style={{ width: 110 }}>
                      <span style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>
                        {l.complete} / {l.total}
                      </span>
                    </Td>
                    <Td style={{ width: 200 }}>
                      <CoverageBar pct={l.coverage} width={140} />
                    </Td>
                    <Td style={{ width: 80 }}>
                      {l.isBase ? (
                        <BaseBadge label={t('base')} />
                      ) : (
                        <span style={{ color: 'var(--tm-text-3)' }}>—</span>
                      )}
                    </Td>
                    <Td style={{ width: 110 }}>
                      {l.isBase ? (
                        <span
                          title={t('base')}
                          style={{ display: 'inline-flex', color: 'var(--tm-text-3)' }}
                        >
                          <Icon name="lock" size={16} color="var(--tm-text-3)" />
                        </span>
                      ) : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <InputSwitch
                            checked={l.isActive}
                            onChange={(e) => void onToggleActive(l.id, Boolean(e.value))}
                            aria-label={t('aria.toggleActive', { name: l.name })}
                          />
                          <Btn
                            variant="danger"
                            size="sm"
                            icon="trash"
                            onClick={() => setPendingDelete(l)}
                            aria-label={t('aria.delete', { name: l.name })}
                          />
                        </span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="tm-table-mobile-cards">
            <div className="tm-card-list">
              {langs.map((l) => (
                <div key={l.id} className="tm-card">
                  <div className="tm-card-row">
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden
                        style={{
                          width: 30,
                          height: 22,
                          borderRadius: 4,
                          background: 'var(--tm-surface-2)',
                          border: '1px solid var(--tm-border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 700,
                          color: 'var(--tm-text-2)',
                          flexShrink: 0,
                        }}
                      >
                        {l.code.slice(0, 2).toUpperCase()}
                      </span>
                      <span style={{ fontWeight: 600 }}>{l.name}</span>
                      {l.isBase && <BaseBadge label={t('base')} />}
                    </span>
                    {!l.isBase && (
                      <Btn
                        variant="danger"
                        size="sm"
                        icon="trash"
                        onClick={() => setPendingDelete(l)}
                        aria-label={t('aria.delete', { name: l.name })}
                      />
                    )}
                  </div>
                  <span
                    style={{
                      fontFamily: 'var(--tm-mono)',
                      fontSize: 12,
                      color: 'var(--tm-text-3)',
                    }}
                  >
                    {l.code}
                  </span>
                  <CoverageBar pct={l.coverage} height={8} />
                  <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                    {t('coverageDetail', { complete: l.complete, draft: l.draft, total: l.total })}
                  </div>
                  {!l.isBase && (
                    <div className="tm-card-row">
                      <span style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
                        {t('col.active')}
                      </span>
                      <InputSwitch
                        checked={l.isActive}
                        onChange={(e) => void onToggleActive(l.id, Boolean(e.value))}
                        aria-label={t('aria.toggleActive', { name: l.name })}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <section>
        <h4
          style={{
            margin: '24px 0 12px',
            fontSize: 14,
            fontWeight: 700,
            color: 'var(--tm-text)',
          }}
        >
          {t('namespaceCoverage')}
        </h4>
        {namespaceCoverage.length === 0 ? (
          <EmptyState
            icon="layers"
            title={t('emptyNamespaces.title')}
            message={t('emptyNamespaces.message')}
          />
        ) : (
          <Accordion>
            {namespaceCoverage.map((ns) => (
              <AccordionTab
                key={ns.namespace}
                header={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="layers" size={15} color="var(--tm-accent)" />
                    <code style={{ fontFamily: 'var(--tm-mono)', fontSize: 12.5 }}>
                      {ns.namespace || t('rootNamespace')}
                    </code>
                    <span style={{ color: 'var(--tm-text-3)', fontSize: 12 }}>
                      {t('keyCount', { count: ns.total })}
                    </span>
                  </span>
                }
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {ns.perLanguage.map((p) => (
                    <div
                      key={p.code}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(80px,120px) 1fr',
                        gap: 10,
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {p.name}
                      </span>
                      <CoverageBar pct={p.coverage} height={6} />
                    </div>
                  ))}
                </div>
              </AccordionTab>
            ))}
          </Accordion>
        )}
      </section>

      <AppDialog
        header={t('addDialog.title')}
        visible={addOpen}
        onHide={() => setAddOpen(false)}
        className="tm-root"
        style={{ width: 420, maxWidth: '95vw' }}
        modal
        dismissableMask
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Field label={t('addDialog.code')}>
            <InputText
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              maxLength={5}
              placeholder="de, pt, zh…"
            />
          </Field>
          <Field label={t('addDialog.name')}>
            <InputText
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              style={{ width: '100%' }}
              placeholder="German, Portuguese…"
            />
          </Field>
          <Field label={t('addDialog.flag')}>
            <InputText
              value={newFlag}
              onChange={(e) => setNewFlag(e.target.value)}
              style={{ width: '100%' }}
              maxLength={4}
            />
          </Field>
          <p style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('addDialog.hint')}</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Btn variant="ghost" onClick={() => setAddOpen(false)}>
              {t('addDialog.cancel')}
            </Btn>
            <Btn
              variant="primary"
              onClick={() => void onAdd()}
              loading={busy}
              disabled={!newCode || !newName}
            >
              {t('addDialog.add')}
            </Btn>
          </div>
        </div>
      </AppDialog>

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

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '11px 16px',
      fontSize: 11,
      fontWeight: 700,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td
    style={{
      padding: '13px 16px',
      fontSize: 13,
      color: 'var(--tm-text)',
      verticalAlign: 'middle',
      ...style,
    }}
  >
    {children}
  </td>
);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--tm-text-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          display: 'block',
          marginBottom: 4,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}
