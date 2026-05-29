'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import type * as d3 from 'd3';
import {
  getContact,
  listCommsLog,
  addCommsLog,
  listRelationships,
  addRelationship,
  removeRelationship,
  detectDuplicates,
  sendEmail,
  sendSms,
  qrCodeUrl,
  type Contact,
  type CommsLog,
  type ContactRelationship,
  type CreateCommsLogInput,
} from '@/lib/api/address-book';
import { computeCompleteness } from '@/lib/contact-completeness';
import { ApiError } from '@/lib/api/client';

type Tab = 'overview' | 'comms' | 'relationships' | 'compose' | 'duplicates';

// ─── Avatar (colorful hash-based, matching list page) ────────────────────────

const AVATAR_COLORS = ['#3b82f6','#0891b2','#059669','#d68800','#9333ea','#0d9488','#dc2626','#4f46e5','#0369a1','#047857','#b45309','#7c3aed'];
function getAvatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length]!;
}

function Avatar({ name, size = 64, status }: { name: string; size?: number; status?: boolean }) {
  const initials = name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const bg = getAvatarColor(name);
  return (
    <div style={{ position: 'relative', display: 'inline-block', flexShrink: 0 }}>
      <div style={{
        width: size, height: size, borderRadius: '50%', background: bg,
        color: '#fff', display: 'inline-flex', alignItems: 'center',
        justifyContent: 'center', fontSize: size * 0.36, fontWeight: 700, lineHeight: 1,
      }}>
        {initials}
      </div>
      {status !== undefined && (
        <span style={{
          position: 'absolute', bottom: 1, right: 1,
          width: Math.max(9, size * 0.15), height: Math.max(9, size * 0.15),
          borderRadius: '50%', background: status ? '#22a06b' : '#94a3b8',
          border: '2px solid white',
        }} />
      )}
    </div>
  );
}

// ─── Tag semantic colors (matching list page) ─────────────────────────────────

const TAG_RULES: { keys: string[]; bg: string; color: string }[] = [
  { keys: ['vip'],                    bg: '#fff7ed', color: '#c2410c' },
  { keys: ['cliente','client'],        bg: '#eff6ff', color: '#1d4ed8' },
  { keys: ['proveedor','vendor','supplier'], bg: '#f0f9ff', color: '#0369a1' },
  { keys: ['consultor','consultant'],  bg: '#f0fdf4', color: '#15803d' },
  { keys: ['aliado','ally','partner'], bg: '#f0fdf4', color: '#166534' },
  { keys: ['inversor','investor'],     bg: '#fefce8', color: '#a16207' },
  { keys: ['internacional','international'], bg: '#eff6ff', color: '#1d4ed8' },
  { keys: ['tech','tecnolog'],         bg: '#ecfeff', color: '#0e7490' },
  { keys: ['nuevo','new'],             bg: '#f0fdf4', color: '#15803d' },
  { keys: ['creativo','creative'],     bg: '#fdf4ff', color: '#7e22ce' },
  { keys: ['freelance'],               bg: '#f1f5f9', color: '#475569' },
  { keys: ['enterprise'],              bg: '#fdf4ff', color: '#7e22ce' },
  { keys: ['analytics'],               bg: '#ecfeff', color: '#0e7490' },
];
function getTagStyle(tag: string): { bg: string; color: string } {
  const lower = tag.toLowerCase();
  for (const rule of TAG_RULES) {
    if (rule.keys.some((k) => lower.startsWith(k))) return { bg: rule.bg, color: rule.color };
  }
  const c = getAvatarColor(tag);
  return { bg: c + '18', color: c };
}

// ─── Completeness ring ────────────────────────────────────────────────────────

function compColor(pct: number) {
  return pct >= 80 ? '#22a06b' : pct >= 50 ? '#d68800' : '#e24c4c';
}

function CompletenessRing({ value, size = 82 }: { value: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (value / 100) * circ;
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={compColor(value)} strokeWidth={stroke}
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 0.5s' }}
      />
    </svg>
  );
}

// ─── Overview tab ─────────────────────────────────────────────────────────────

function SectionCard({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-50, #f8fafc)' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
          <i className={`pi ${icon}`} style={{ marginRight: 7, color: 'var(--color-primary)' }} />{title}
        </span>
      </div>
      <div>{children}</div>
    </div>
  );
}

function SectionRow({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: '1rem', padding: '10px 16px', borderBottom: '1px solid var(--color-border)', alignItems: full ? 'flex-start' : 'center' }}>
      <span style={{ minWidth: 150, fontSize: 13, color: 'var(--color-muted)', fontWeight: 600, flexShrink: 0 }}>{label}</span>
      <span style={{ flex: 1, fontSize: 14, color: 'var(--color-fg)', lineHeight: 1.5 }}>{children}</span>
    </div>
  );
}

function OverviewTab({ contact }: { contact: Contact }) {
  const toast = useRef<Toast>(null);
  const emails = Array.isArray(contact.emails) ? contact.emails as string[] : contact.email ? [contact.email] : [];
  const phones = Array.isArray(contact.phones) ? contact.phones as string[] : contact.phone ? [contact.phone] : [];

  const isOverdue = contact.followUpAt && new Date(contact.followUpAt) < new Date();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Toast ref={toast} />

      {/* Grouped cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14, alignItems: 'start' }}>
        <SectionCard title="Información de contacto" icon="pi-id-card">
          <SectionRow label="Emails">
            {emails.length ? emails.map((e) => <a key={e} href={`mailto:${e}`} style={{ display: 'block', color: 'var(--color-primary)' }}>{e}</a>) : '—'}
          </SectionRow>
          <SectionRow label="Teléfonos">
            {phones.length ? phones.map((p) => <a key={p} href={`tel:${p}`} style={{ display: 'block', color: 'var(--color-primary)' }}>{p}</a>) : '—'}
          </SectionRow>
          <SectionRow label="Dirección">{contact.address ?? '—'}</SectionRow>
        </SectionCard>

        <SectionCard title="Datos profesionales" icon="pi-briefcase">
          <SectionRow label="Organización">{contact.organization ?? '—'}</SectionRow>
          <SectionRow label="Cargo">{contact.jobCt ?? '—'}</SectionRow>
          <SectionRow label="Tipo de contacto">
            {contact.contactTypeCt
              ? <Tag value={contact.contactTypeCt} style={{ fontSize: 12 }} />
              : '—'}
          </SectionRow>
        </SectionCard>

        <SectionCard title="Preferencias y consentimiento" icon="pi-cog">
          <SectionRow label="Idioma">{contact.languagePref ?? '—'}</SectionRow>
          <SectionRow label="Consentimiento (RGPD)">
            {contact.consentGiven
              ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Tag value="Otorgado" severity="success" icon="pi pi-check" style={{ fontSize: 12 }} />
                  {contact.consentDate && <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{new Date(contact.consentDate).toLocaleDateString()}</span>}
                </span>
              : <Tag value="No registrado" severity="danger" icon="pi pi-times" style={{ fontSize: 12 }} />}
          </SectionRow>
          <SectionRow label="Seguimiento">
            {contact.followUpAt
              ? <span style={{ color: isOverdue ? '#dc2626' : undefined, fontWeight: isOverdue ? 600 : undefined }}>
                  {new Date(contact.followUpAt).toLocaleDateString()}
                  {isOverdue && <span style={{ marginLeft: 8, fontSize: 12, color: '#dc2626' }}>(vencido)</span>}
                </span>
              : '—'}
          </SectionRow>
        </SectionCard>

        <SectionCard title="Notas" icon="pi-file-edit">
          <SectionRow label="Notas generales" full>
            {contact.notes
              ? <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{contact.notes}</p>
              : <span style={{ color: 'var(--color-muted)', fontStyle: 'italic' }}>Sin notas</span>}
          </SectionRow>
          {contact.accessibilityNotes && (
            <SectionRow label="Accesibilidad" full>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{contact.accessibilityNotes}</p>
            </SectionRow>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

// ─── Comms log tab ────────────────────────────────────────────────────────────

function CommsTab({ contactId }: { contactId: string }) {
  const [items, setItems] = useState<CommsLog[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CreateCommsLogInput>({ actionType: 'note' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(cursor?: string, append = false) {
    try {
      const result = await listCommsLog(contactId, { cursor });
      setItems((prev) => append && prev ? [...prev, ...result.items] : result.items);
      setNextCursor(result.nextCursor);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load excluded
  useEffect(() => { void load(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const entry = await addCommsLog(contactId, form);
      setItems((prev) => [entry, ...(prev ?? [])]);
      setForm({ actionType: 'note' });
      setShowForm(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ACTION_LABELS: Record<string, string> = {
    email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp', call: 'Call', note: 'Note', meeting: 'Meeting',
  };
  const ACTION_ICONS: Record<string, string> = {
    email: 'pi-envelope', sms: 'pi-comment', whatsapp: 'pi-whatsapp', call: 'pi-phone', note: 'pi-file-edit', meeting: 'pi-calendar',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button label={showForm ? 'Cancel' : 'Log activity'} icon={showForm ? 'pi pi-times' : 'pi pi-plus'} size="small" onClick={() => setShowForm((v) => !v)} />
      </div>

      {showForm && (
        <form onSubmit={submit} style={S.card}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={S.fieldLabel}>Type</label>
              <select value={form.actionType} onChange={(e) => setForm((f) => ({ ...f, actionType: e.target.value as CreateCommsLogInput['actionType'] }))} style={S.select}>
                {Object.entries(ACTION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={S.fieldLabel}>Direction</label>
              <select value={form.direction ?? ''} onChange={(e) => setForm((f) => ({ ...f, direction: (e.target.value as 'inbound' | 'outbound') || undefined }))} style={S.select}>
                <option value="">—</option>
                <option value="inbound">Inbound</option>
                <option value="outbound">Outbound</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={S.fieldLabel}>Subject</label>
            <InputText value={form.subject ?? ''} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value || undefined }))} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={S.fieldLabel}>Body / Notes</label>
            <InputTextarea value={form.body ?? ''} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value || undefined }))} rows={3} style={{ width: '100%', resize: 'vertical' }} />
          </div>
          {error && <p style={{ color: '#dc2626', fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" label={busy ? 'Saving…' : 'Save'} loading={busy} size="small" />
          </div>
        </form>
      )}

      {/* Timeline */}
      {!items && <p style={S.muted}>Loading…</p>}
      {items?.length === 0 && <p style={S.muted}>No activity logged yet.</p>}
      {items && items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {items.map((entry, idx) => (
            <div key={entry.id} style={{ display: 'flex', gap: 14, paddingBottom: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%', background: 'var(--color-primary)',
                  color: 'var(--color-primary-fg)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <i className={`pi ${ACTION_ICONS[entry.actionType] ?? 'pi-circle'}`} style={{ fontSize: 13 }} />
                </div>
                {idx < (items.length - 1) && <div style={{ width: 2, flex: 1, background: 'var(--color-border)', minHeight: 16 }} />}
              </div>
              <div style={{ flex: 1, paddingTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontWeight: 500, fontSize: 13 }}>
                    {ACTION_LABELS[entry.actionType] ?? entry.actionType}
                    {entry.direction && <span style={{ color: 'var(--color-muted)', fontSize: 11, marginLeft: 6 }}>({entry.direction})</span>}
                  </span>
                  <span style={{ color: 'var(--color-muted)', fontSize: 11 }}>{new Date(entry.createdAt).toLocaleString()}</span>
                </div>
                {entry.subject && <p style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 500 }}>{entry.subject}</p>}
                {entry.body && <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)', whiteSpace: 'pre-wrap' }}>{entry.body}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
      {nextCursor && <Button label="Load more" severity="secondary" text size="small" onClick={() => load(nextCursor, true)} />}
    </div>
  );
}

// ─── Relationships tab with D3 force graph ────────────────────────────────────

function RelationshipsTab({ contactId }: { contactId: string }) {
  const [items, setItems] = useState<ContactRelationship[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [toId, setToId] = useState('');
  const [relType, setRelType] = useState('colleague');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'graph'>('list');
  const svgRef = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try { setItems(await listRelationships(contactId)); }
    catch (e) { setError(e instanceof ApiError ? e.code : (e as Error).message); }
  }, [contactId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => { void load(); }, []);

  // D3 force graph — d3 is imported lazily so it stays out of this route's
  // initial compile/bundle graph (faster dev navigation).
  useEffect(() => {
    if (view !== 'graph' || !items || !svgRef.current) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const d3 = await import('d3');
      if (cancelled || view !== 'graph' || !items || !svgRef.current) return;
      const svg = d3.select(svgRef.current);
      svg.selectAll('*').remove();

      const width = svgRef.current.clientWidth || 500;
      const height = 320;

      type GraphNode = d3.SimulationNodeDatum & { id: string; label: string; isSelf: boolean };
      type GraphLink = d3.SimulationLinkDatum<GraphNode> & { label: string };

      const nodes: GraphNode[] = [{ id: contactId, label: 'Self', isSelf: true }];
      const links: GraphLink[] = [];
      for (const rel of items) {
        const otherId = rel.fromId === contactId ? rel.toId : rel.fromId;
        if (!nodes.find((n) => n.id === otherId)) {
          nodes.push({ id: otherId, label: otherId.slice(0, 8) + '…', isSelf: false });
        }
        links.push({ source: contactId, target: otherId, label: rel.relationshipType });
      }

      const sim = d3.forceSimulation<GraphNode>(nodes)
        .force('link', d3.forceLink<GraphNode, GraphLink>(links).id((d) => d.id).distance(100))
        .force('charge', d3.forceManyBody().strength(-200))
        .force('center', d3.forceCenter(width / 2, height / 2));

      const link = svg.append('g').selectAll('line').data(links).join('line')
        .attr('stroke', '#cbd5e1').attr('stroke-width', 2);

      const linkLabel = svg.append('g').selectAll('text').data(links).join('text')
        .text((d) => d.label).attr('font-size', 10).attr('fill', '#64748b').attr('text-anchor', 'middle');

      const node = svg.append('g').selectAll<SVGCircleElement, GraphNode>('circle').data(nodes).join('circle')
        .attr('r', (d) => d.isSelf ? 16 : 12)
        .attr('fill', (d) => d.isSelf ? 'var(--color-primary)' : '#94a3b8')
        .attr('stroke', '#fff').attr('stroke-width', 2)
        .call(d3.drag<SVGCircleElement, GraphNode>()
          .on('start', (event, d) => { if (!event.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
          .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y; })
          .on('end', (event, d) => { if (!event.active) sim.alphaTarget(0); d.fx = null; d.fy = null; })
        );

      const label = svg.append('g').selectAll('text').data(nodes).join('text')
        .text((d) => d.label).attr('font-size', 11).attr('fill', '#1e293b')
        .attr('text-anchor', 'middle').attr('dy', 28);

      sim.on('tick', () => {
        link
          .attr('x1', (d) => (d.source as GraphNode).x ?? 0)
          .attr('y1', (d) => (d.source as GraphNode).y ?? 0)
          .attr('x2', (d) => (d.target as GraphNode).x ?? 0)
          .attr('y2', (d) => (d.target as GraphNode).y ?? 0);
        linkLabel
          .attr('x', (d) => (((d.source as GraphNode).x ?? 0) + ((d.target as GraphNode).x ?? 0)) / 2)
          .attr('y', (d) => (((d.source as GraphNode).y ?? 0) + ((d.target as GraphNode).y ?? 0)) / 2);
        node.attr('cx', (d) => d.x ?? 0).attr('cy', (d) => d.y ?? 0);
        label.attr('x', (d) => d.x ?? 0).attr('y', (d) => d.y ?? 0);
      });

      cleanup = () => sim.stop();
    })();
    return () => { cancelled = true; cleanup?.(); };
  }, [view, items, contactId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!toId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const rel = await addRelationship(contactId, { toId: toId.trim(), relationshipType: relType });
      setItems((prev) => [...(prev ?? []), rel]);
      setToId(''); setShowForm(false);
    } catch (e) { setError(e instanceof ApiError ? e.code : (e as Error).message); }
    finally { setBusy(false); }
  }

  async function remove(rel: ContactRelationship) {
    if (!confirm('Remove this relationship?')) return;
    try {
      await removeRelationship(contactId, rel.id);
      setItems((prev) => prev?.filter((r) => r.id !== rel.id) ?? null);
    } catch (e) { setError(e instanceof ApiError ? e.code : (e as Error).message); }
  }

  const REL_TYPES = ['colleague', 'manager', 'report', 'partner', 'family', 'referral', 'other'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <Button label={view === 'list' ? 'Graph view' : 'List view'} icon={view === 'list' ? 'pi pi-share-alt' : 'pi pi-list'} severity="secondary" outlined size="small" onClick={() => setView((v) => v === 'list' ? 'graph' : 'list')} />
        <Button label={showForm ? 'Cancel' : 'Link contact'} icon={showForm ? 'pi pi-times' : 'pi pi-plus'} size="small" onClick={() => setShowForm((v) => !v)} />
      </div>

      {showForm && (
        <form onSubmit={submit} style={S.card}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={S.fieldLabel}>Contact ID</label>
              <InputText value={toId} onChange={(e) => setToId(e.target.value)} placeholder="Contact UUID" required style={{ width: '100%' }} />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={S.fieldLabel}>Relationship</label>
              <select value={relType} onChange={(e) => setRelType(e.target.value)} style={S.select}>
                {REL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          {error && <p style={{ color: '#dc2626', fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" label={busy ? 'Saving…' : 'Link'} loading={busy} size="small" />
          </div>
        </form>
      )}

      {view === 'graph' && (
        <div style={S.card}>
          <svg ref={svgRef} style={{ width: '100%', height: 320 }} />
        </div>
      )}

      {view === 'list' && (
        <>
          {!items && <p style={S.muted}>Loading…</p>}
          {items?.length === 0 && <p style={S.muted}>No linked contacts.</p>}
          {items && items.length > 0 && (
            <table style={S.table}>
              <thead><tr>
                <th style={S.th}>Contact</th>
                <th style={S.th}>Relationship</th>
                <th style={S.th}>Direction</th>
                <th style={S.th} />
              </tr></thead>
              <tbody>
                {items.map((r) => {
                  const isFrom = r.fromId === contactId;
                  return (
                    <tr key={r.id} style={S.tr}>
                      <td style={S.td}>
                        <Link href={`/address-book/${isFrom ? r.toId : r.fromId}`} style={{ color: 'var(--color-primary)', fontSize: 13 }}>
                          {isFrom ? r.toId : r.fromId}
                        </Link>
                      </td>
                      <td style={S.td}><Tag value={r.relationshipType} style={{ fontSize: 11 }} /></td>
                      <td style={S.td}><span style={{ fontSize: 12 }}>{isFrom ? '→ To' : '← From'}</span></td>
                      <td style={S.td}>
                        <Button icon="pi pi-trash" size="small" text severity="danger" onClick={() => remove(r)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

// ─── Compose tab (send email / SMS) ──────────────────────────────────────────

function ComposeTab({ contact }: { contact: Contact }) {
  const [mode, setMode] = useState<'email' | 'sms'>('email');
  const [to, setTo] = useState(contact.email ?? '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'email') {
        await sendEmail(contact.id, { to, subject, body });
      } else {
        await sendSms(contact.id, { to, body });
      }
      setSent(true);
      setSubject('');
      setBody('');
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button label="Email" icon="pi pi-envelope" size="small" severity={mode === 'email' ? 'info' : 'secondary'} outlined={mode !== 'email'} onClick={() => { setMode('email'); setTo(contact.email ?? ''); setSent(false); }} />
        <Button label="SMS" icon="pi pi-comment" size="small" severity={mode === 'sms' ? 'info' : 'secondary'} outlined={mode !== 'sms'} onClick={() => { setMode('sms'); setTo(contact.phone ?? ''); setSent(false); }} />
      </div>

      {sent && <p style={{ color: '#16a34a', fontSize: 13, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '8px 12px', margin: 0 }}>Message sent successfully.</p>}

      <form onSubmit={send} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={S.fieldLabel}>{mode === 'email' ? 'To (email)' : 'To (phone)'}</label>
          <InputText value={to} onChange={(e) => setTo(e.target.value)} required type={mode === 'email' ? 'email' : 'tel'} style={{ width: '100%' }} />
        </div>
        {mode === 'email' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={S.fieldLabel}>Subject</label>
            <InputText value={subject} onChange={(e) => setSubject(e.target.value)} required style={{ width: '100%' }} />
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={S.fieldLabel}>Message</label>
          <InputTextarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} required style={{ width: '100%', resize: 'vertical' }} />
        </div>
        {error && <p style={{ color: '#dc2626', fontSize: 13, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="submit" label={busy ? 'Sending…' : 'Send'} icon="pi pi-send" loading={busy} size="small" />
        </div>
      </form>
    </div>
  );
}

// ─── Duplicates tab ───────────────────────────────────────────────────────────

function DuplicatesTab({ contactId }: { contactId: string }) {
  const [dupes, setDupes] = useState<Contact[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    detectDuplicates(contactId)
      .then(setDupes)
      .catch(() => setDupes([]))
      .finally(() => setLoading(false));
  }, [contactId]);

  if (loading) return <p style={S.muted}>Scanning for duplicates…</p>;
  if (!dupes?.length) return <p style={S.muted}>No potential duplicates found.</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>
        {dupes.length} potential duplicate(s) found. Go to <Link href="/address-book/quality" style={{ color: 'var(--color-primary)' }}>Data Quality</Link> to merge.
      </p>
      {dupes.map((d) => (
        <div key={d.id} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 500 }}>{d.firstName} {d.lastName}</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{d.email ?? '—'} · {d.organization ?? '—'}</div>
            </div>
            <Link href={`/address-book/${d.id}`} style={{ fontSize: 12, color: 'var(--color-primary)' }}>View →</Link>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const tn = useTranslations('navigation.items');
  const toast = useRef<Toast>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [error, setError] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const fetchContact = useCallback(() => {
    getContact(id).then(setContact).catch((e: unknown) => {
      setError(e instanceof ApiError ? (e as ApiError).code : (e as Error).message);
    });
  }, [id]);

  useEffect(() => { fetchContact(); }, [fetchContact]);

  async function handleSoftDelete() {
    if (!contact) return;
    confirmDialog({
      message: t('addressBook.detail.deleteConfirm', { name: `${contact.firstName} ${contact.lastName}` }),
      header: t('addressBook.deleteHeader'),
      icon: 'pi pi-trash',
      accept: async () => {
        try {
          const { deleteContact } = await import('@/lib/api/address-book');
          await deleteContact(id);
          router.push('/address-book');
        } catch {
          toast.current?.show({ severity: 'error', summary: t('addressBook.deleteFailed'), life: 3000 });
        }
      },
    });
  }

  if (error) return <p style={{ color: '#dc2626', padding: 24 }}>{error}</p>;
  if (!contact) return <p style={{ padding: 24, color: 'var(--color-muted)' }}>{t('addressBook.loading')}</p>;

  const fullName = `${contact.firstName} ${contact.lastName}`;
  const tags = Array.isArray(contact.tags) ? contact.tags as string[] : [];
  const emails = Array.isArray(contact.emails) ? contact.emails as string[] : contact.email ? [contact.email] : [];
  const phones = Array.isArray(contact.phones) ? contact.phones as string[] : contact.phone ? [contact.phone] : [];
  const isVip = tags.includes('VIP');
  const isOverdue = contact.followUpAt && new Date(contact.followUpAt) < new Date();
  const pct = computeCompleteness({
    email: contact.email,
    phone: contact.phone,
    organization: contact.organization,
    address: contact.address,
    contactTypeCt: contact.contactTypeCt,
    jobCt: contact.jobCt,
    notes: contact.notes,
    tags: Array.isArray(contact.tags) ? contact.tags as string[] : [],
    consentGiven: contact.consentGiven,
    languagePref: contact.languagePref,
  });
  const TABS: Array<{ key: Tab; label: string; icon: string }> = [
    { key: 'overview',       label: t('addressBook.detail.tabOverview'),       icon: 'pi-user' },
    { key: 'comms',          label: t('addressBook.detail.tabActivity'),        icon: 'pi-history' },
    { key: 'relationships',  label: t('addressBook.detail.tabRelationships'),   icon: 'pi-share-alt' },
    { key: 'compose',        label: t('addressBook.detail.tabCompose'),         icon: 'pi-send' },
    { key: 'duplicates',     label: t('addressBook.detail.tabDuplicates'),      icon: 'pi-clone' },
  ];

  return (
    <main style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <Toast ref={toast} />
      <ConfirmDialog />

      {/* ── Fixed header block ─────────────────────────────────────── */}
      <div style={{ flexShrink: 0, padding: '16px 24px 0', borderBottom: '1px solid var(--color-border)' }}>

        {/* Breadcrumb */}
        <p style={{ margin: '0 0 14px', color: 'var(--color-muted)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Link href="/address-book" style={{ color: 'var(--color-primary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <i className="pi pi-arrow-left" style={{ fontSize: 11 }} />{tn('directory')}
          </Link>
          <i className="pi pi-angle-right" style={{ fontSize: 11 }} />
          <span style={{ color: 'var(--color-fg)', fontWeight: 600 }}>{fullName}</span>
        </p>

        {/* Hero */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18, marginBottom: 16, flexWrap: 'wrap' }}>
          {/* Avatar with completeness ring */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <CompletenessRing value={pct} size={82} />
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
              <Avatar name={fullName} size={56} status={contact.status as boolean | undefined} />
            </div>
          </div>

          {/* Name + meta */}
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{fullName}</h1>
              {isVip && (
                <span style={{ ...tagChipStyle('#fff7ed','#c2410c'), fontWeight: 700, display:'inline-flex', alignItems:'center', gap:4 }}>
                  <i className="pi pi-star-fill" style={{ fontSize: 10 }} /> VIP
                </span>
              )}
              {isOverdue && (
                <span style={{ ...tagChipStyle('#fef2f2','#b91c1c'), display:'inline-flex', alignItems:'center', gap:4 }}>
                  <i className="pi pi-clock" style={{ fontSize: 10 }} />
                  {t('addressBook.detail.overdueLabel') ?? 'Seguimiento vencido'}
                </span>
              )}
            </div>
            {contact.jobCt && <p style={{ margin: '0 0 2px', fontSize: 14 }}>{contact.jobCt}</p>}
            {contact.organization && (
              <p style={{ margin: '0 0 6px', color: 'var(--color-muted)', fontSize: 13 }}>
                <i className="pi pi-building" style={{ fontSize: 11, marginRight: 4 }} />{contact.organization}
              </p>
            )}
            {tags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {tags.map((tag) => {
                  const { bg, color } = getTagStyle(tag);
                  return (
                    <span key={tag} style={tagChipStyle(bg, color)}>{tag}</span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {emails[0] && (
              <a href={`mailto:${emails[0]}`} style={{ textDecoration: 'none' }}>
                <Button label="Email" icon="pi pi-envelope" size="small" severity="secondary" outlined />
              </a>
            )}
            {phones[0] && (
              <a href={`tel:${phones[0]}`} style={{ textDecoration: 'none' }}>
                <Button label="Llamar" icon="pi pi-phone" size="small" severity="secondary" outlined />
              </a>
            )}
            <Button label={t('addressBook.edit')} icon="pi pi-pencil" size="small" onClick={() => router.push(`/address-book/${id}/edit`)} />
            <Button icon="pi pi-qrcode" size="small" severity="secondary" outlined onClick={() => setShowQr(true)} tooltip={t('addressBook.detail.qrCode')} />
            <Button icon="pi pi-trash" size="small" severity="danger" outlined onClick={handleSoftDelete} tooltip={t('addressBook.delete')} />
          </div>
        </div>

        {/* Stat cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
          {[
            { label: t('addressBook.detail.statCompleteness'), value: `${pct}%`, color: compColor(pct), icon: 'pi-chart-pie' },
            {
              label: t('addressBook.detail.statAiScore'),
              value: contact.aiScore !== null ? String(Math.round(contact.aiScore as number)) : '—',
              color: 'var(--color-primary)', icon: 'pi-sparkles',
            },
            {
              label: t('addressBook.detail.statLastContact'),
              value: contact.lastContactedAt
                ? new Date(contact.lastContactedAt).toLocaleDateString(undefined, { day: '2-digit', month: 'short' })
                : '—',
              color: 'var(--color-fg)', icon: 'pi-clock',
            },
            {
              label: t('addressBook.detail.statStatus'),
              value: contact.status ? t('addressBook.detail.statStatusActive') : t('addressBook.detail.statStatusInactive'),
              color: contact.status ? '#22c55e' : '#94a3b8', icon: 'pi-circle-fill',
            },
          ].map(({ label, value, color, icon }) => (
            <div key={label} className="p-card p-component" style={{ padding: '12px 18px', borderRadius: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <i className={`pi ${icon}`} style={{ fontSize: 12, color: 'var(--color-muted)' }} />
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
              </div>
              <span style={{ fontSize: 26, fontWeight: 700, color }}>{value}</span>
            </div>
          ))}
        </div>

        {/* Tabs nav — PrimeReact tabview structure */}
        <div className="p-tabview p-component">
          <ul className="p-tabview-nav" role="tablist" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', gap: 0, borderBottom: '2px solid var(--color-border)', flexWrap: 'nowrap', overflowX: 'auto' }}>
            {TABS.map((tab_item) => (
              <li key={tab_item.key} className={`p-tabview-header${tab === tab_item.key ? ' p-highlight' : ''}`} role="presentation">
                <a
                  role="tab"
                  className="p-tabview-nav-link"
                  aria-selected={tab === tab_item.key}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px',
                    borderTop: 'none', borderLeft: 'none', borderRight: 'none',
                    borderBottom: tab === tab_item.key ? '2px solid var(--color-primary)' : '2px solid transparent',
                    marginBottom: -2, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap',
                    fontWeight: tab === tab_item.key ? 600 : 400,
                    color: tab === tab_item.key ? 'var(--color-primary)' : 'var(--color-muted)',
                    background: 'none', textDecoration: 'none',
                  }}
                  onClick={() => setTab(tab_item.key)}
                >
                  <span className={`p-tabview-left-icon pi ${tab_item.icon}`} style={{ fontSize: 13 }} />
                  <span className="p-tabview-title">{tab_item.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>{/* end fixed header block */}

      {/* ── Scrollable tab content ──────────────────────────────────── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px 40px' }}>
        {tab === 'overview' && <OverviewTab contact={contact} />}
        {tab === 'comms' && <CommsTab contactId={id} />}
        {tab === 'relationships' && <RelationshipsTab contactId={id} />}
        {tab === 'compose' && <ComposeTab contact={contact} />}
        {tab === 'duplicates' && <DuplicatesTab contactId={id} />}
      </div>

      {/* QR Dialog */}
      <Dialog visible={showQr} onHide={() => setShowQr(false)} header={t('addressBook.detail.qrDialogTitle')} style={{ width: 320 }} modal>
        {/* biome-ignore lint/performance/noImgElement: dynamic server-side QR generation */}
        <img src={qrCodeUrl(id)} alt="QR Code" style={{ width: '100%', imageRendering: 'pixelated' }} />
        <p style={{ fontSize: 12, color: 'var(--color-muted)', textAlign: 'center', margin: '8px 0 0' }}>
          {t('addressBook.detail.qrScanHint')}
        </p>
      </Dialog>
    </main>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function tagChipStyle(bg: string, color: string): React.CSSProperties {
  return {
    display: 'inline-block', padding: '2px 8px', borderRadius: 12,
    fontSize: 11, fontWeight: 600, background: bg, color,
  };
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  card: { background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 8, padding: 14 },
  infoRow: { display: 'flex', gap: 16, alignItems: 'flex-start', borderBottom: '1px solid var(--color-border)', paddingBottom: 10 },
  infoLabel: { minWidth: 130, fontSize: 13, color: 'var(--color-muted)', fontWeight: 500, flexShrink: 0 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 12px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, whiteSpace: 'nowrap', fontSize: 13 },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '8px 12px', verticalAlign: 'middle' },
  fieldLabel: { fontSize: 13, fontWeight: 500, color: 'var(--color-muted)' },
  select: { padding: '7px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 14, color: 'var(--color-fg)', background: 'var(--color-bg)', width: '100%' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
