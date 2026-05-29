'use client';

import { useState } from 'react';
import { Accordion, AccordionTab } from 'primereact/accordion';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputSwitch } from 'primereact/inputswitch';
import { useRouter } from 'next/navigation';
import {
  addLanguage,
  deleteLanguage,
  patchLanguage,
} from '@/lib/api/translations';
import { Btn, CoverageBar, StatusTag, Icon } from '../_components/ui';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';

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

export interface LanguagesClientProps {
  initialCoverage: LangRow[];
  namespaceCoverage: NamespaceRow[];
}

export function LanguagesClient({ initialCoverage, namespaceCoverage }: LanguagesClientProps) {
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [langs, setLangs] = useState<LangRow[]>(initialCoverage);
  const [addOpen, setAddOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newFlag, setNewFlag] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => router.refresh();

  const onToggleActive = async (id: string, isActive: boolean) => {
    try {
      await patchLanguage(id, { isActive });
      setLangs((rows) => rows.map((r) => (r.id === id ? { ...r, isActive } : r)));
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Error', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  const onDelete = async (row: LangRow) => {
    if (row.isBase) return;
    if (!window.confirm(`Delete language "${row.name}"? Empty draft values will be removed.`)) return;
    try {
      await deleteLanguage(row.id);
      setLangs((rows) => rows.filter((r) => r.id !== row.id));
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Delete failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  const onAdd = async () => {
    setBusy(true);
    try {
      await addLanguage({ code: newCode.toLowerCase(), name: newName, flag: newFlag || null });
      toastRef.current?.show({ severity: 'success', summary: 'Added', detail: newName, life: 2500 });
      setAddOpen(false);
      setNewCode('');
      setNewName('');
      setNewFlag('');
      refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Add failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>Languages</h2>
        <Btn variant="primary" icon="plus" onClick={() => setAddOpen(true)}>
          Add language
        </Btn>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 8, overflow: 'hidden' }}>
        <thead style={{ background: '#fafbfd' }}>
          <tr>
            <Th>Language</Th>
            <Th>Code</Th>
            <Th>Coverage</Th>
            <Th>Active</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {langs.map((l) => (
            <tr key={l.id} style={{ borderTop: '1px solid var(--tm-border)' }}>
              <Td>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {l.flag && <span>{l.flag}</span>}
                  <span style={{ fontWeight: 500 }}>{l.name}</span>
                  {l.isBase && <StatusTag status="DRAFT" small />}
                </span>
              </Td>
              <Td style={{ fontFamily: 'var(--tm-mono)', fontSize: 12 }}>{l.code}</Td>
              <Td style={{ width: 220 }}>
                <CoverageBar pct={l.coverage} />
                <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                  {l.complete} published · {l.draft} draft · {l.total} total
                </div>
              </Td>
              <Td>
                <InputSwitch
                  checked={l.isActive}
                  onChange={(e) => void onToggleActive(l.id, Boolean(e.value))}
                  disabled={l.isBase}
                />
              </Td>
              <Td>
                <button
                  type="button"
                  onClick={() => void onDelete(l)}
                  disabled={l.isBase}
                  title={l.isBase ? 'Base language cannot be deleted' : 'Delete'}
                  style={{
                    border: 'none',
                    background: 'none',
                    cursor: l.isBase ? 'not-allowed' : 'pointer',
                    color: l.isBase ? 'var(--tm-text-3)' : '#dc2626',
                  }}
                >
                  <Icon name="trash" size={14} color="currentColor" />
                </button>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>

      <div>
        <h3 style={{ fontSize: 13, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '16px 0 8px' }}>
          Coverage by namespace
        </h3>
        <Accordion>
          {namespaceCoverage.map((ns) => (
            <AccordionTab
              key={ns.namespace}
              header={
                <span>
                  <code style={{ fontFamily: 'var(--tm-mono)', marginRight: 8 }}>{ns.namespace || '(root)'}</code>
                  <span style={{ color: 'var(--tm-text-3)', fontSize: 12 }}>{ns.total} keys</span>
                </span>
              }
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {ns.perLanguage.map((p) => (
                  <div key={p.code} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 60px', gap: 10, alignItems: 'center' }}>
                    <span style={{ fontSize: 13 }}>{p.name}</span>
                    <CoverageBar pct={p.coverage} height={6} />
                    <span style={{ fontSize: 12, textAlign: 'right', color: 'var(--tm-text-3)' }}>{p.coverage}%</span>
                  </div>
                ))}
              </div>
            </AccordionTab>
          ))}
        </Accordion>
      </div>

      <Dialog header="Add language" visible={addOpen} onHide={() => setAddOpen(false)} style={{ width: 420 }} modal dismissableMask>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Field label="Code (e.g. fr, pt)">
            <InputText value={newCode} onChange={(e) => setNewCode(e.target.value)} style={{ width: '100%' }} maxLength={5} />
          </Field>
          <Field label="Name">
            <InputText value={newName} onChange={(e) => setNewName(e.target.value)} style={{ width: '100%' }} />
          </Field>
          <Field label="Flag emoji (optional)">
            <InputText value={newFlag} onChange={(e) => setNewFlag(e.target.value)} style={{ width: '100%' }} maxLength={4} />
          </Field>
          <p style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
            Adding a language bulk-creates empty DRAFT values for every existing key.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Btn variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => void onAdd()} loading={busy} disabled={!newCode || !newName}>
              Add
            </Btn>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '10px 12px',
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ padding: '10px 12px', fontSize: 13, color: 'var(--tm-text)', verticalAlign: 'middle', ...style }}>{children}</td>
);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>{label}</label>
      {children}
    </div>
  );
}
