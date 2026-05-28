'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { ProgressBar } from 'primereact/progressbar';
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
  enrichContact,
  detectDuplicates,
  hardDeleteContact,
  sendEmail,
  sendSms,
  vcardUrl,
  qrCodeUrl,
  type Contact,
  type CommsLog,
  type ContactRelationship,
  type CreateCommsLogInput,
} from '@/lib/api/address-book';
import { computeCompleteness } from '@/lib/contact-completeness';
import { ApiError } from '@/lib/api/client';

type Tab = 'overview' | 'comms' | 'relationships' | 'compose' | 'duplicates';

// ─── Avatar ──────────────────────────────────────────────────────────────────

function Avatar({ hash, name, size = 64 }: { hash: string | null; name: string; size?: number }) {
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  if (hash) {
    return (
      // biome-ignore lint/performance/noImgElement: external gravatar
      <img src={`https://www.gravatar.com/avatar/${hash}?d=identicon&s=${size * 2}`}
        width={size} height={size} alt={name} style={{ borderRadius: '50%' }} />
    );
  }
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', background: 'var(--color-primary)',
      color: 'var(--color-primary-fg)', display: 'inline-flex', alignItems: 'center',
      justifyContent: 'center', fontSize: size * 0.36, fontWeight: 700,
    }}>
      {initials}
    </span>
  );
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

function OverviewTab({ contact, onRefresh }: { contact: Contact; onRefresh: () => void }) {
  const [enriching, setEnriching] = useState(false);
  const toast = useRef<Toast>(null);
  const emails = Array.isArray(contact.emails) ? contact.emails as string[] : contact.email ? [contact.email] : [];
  const phones = Array.isArray(contact.phones) ? contact.phones as string[] : contact.phone ? [contact.phone] : [];
  const tags = Array.isArray(contact.tags) ? contact.tags as string[] : [];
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
  const pctColor = pct >= 80 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#ef4444';

  async function handleEnrich() {
    setEnriching(true);
    try {
      await enrichContact(contact.id);
      toast.current?.show({ severity: 'info', summary: 'Enrich job queued', detail: 'Data will update shortly.', life: 3000 });
      onRefresh();
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Enrich failed', life: 3000 });
    } finally {
      setEnriching(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Toast ref={toast} />

      {/* Completeness */}
      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 500 }}>Profile completeness — {pct}%</span>
          <Button label="Enrich" icon="pi pi-sparkles" size="small" text onClick={handleEnrich} loading={enriching} />
        </div>
        <ProgressBar value={pct} showValue={false} style={{ height: 6 }} color={pctColor} />
      </div>

      {/* Tags */}
      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {tags.map((t) => <Tag key={t} value={t} style={{ fontSize: 12 }} />)}
        </div>
      )}

      {/* Fields */}
      {contact.organization && <InfoRow label="Organization" value={contact.organization} />}
      {contact.contactTypeCt && <InfoRow label="Type" value={contact.contactTypeCt} />}
      {contact.jobCt && <InfoRow label="Job title" value={contact.jobCt} />}
      {emails.length > 0 && (
        <div style={S.infoRow}>
          <span style={S.infoLabel}>Emails</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {emails.map((e) => <a key={e} href={`mailto:${e}`} style={{ fontSize: 14, color: 'var(--color-primary)' }}>{e}</a>)}
          </div>
        </div>
      )}
      {phones.length > 0 && (
        <div style={S.infoRow}>
          <span style={S.infoLabel}>Phones</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {phones.map((p) => <a key={p} href={`tel:${p}`} style={{ fontSize: 14, color: 'var(--color-primary)' }}>{p}</a>)}
          </div>
        </div>
      )}
      {contact.address && <InfoRow label="Address" value={contact.address} />}
      {contact.languagePref && <InfoRow label="Language" value={contact.languagePref} />}
      {typeof contact.latitude === 'number' && typeof contact.longitude === 'number' && (
        <InfoRow
          label="Coordinates"
          value={`${contact.latitude.toFixed(5)}, ${contact.longitude.toFixed(5)}`}
          link={`https://www.openstreetmap.org/?mlat=${contact.latitude}&mlon=${contact.longitude}#map=16`}
          linkLabel="View map ↗"
        />
      )}
      {contact.linkedEntityType && (
        <InfoRow label="Linked to" value={`${contact.linkedEntityType} / ${contact.linkedEntityId ?? '—'}`} />
      )}
      <InfoRow label="Consent" value={contact.consentGiven ? `Yes${contact.consentDate ? ` (${new Date(contact.consentDate).toLocaleDateString()})` : ''}` : 'No'} />
      {contact.followUpAt && (
        <InfoRow
          label="Follow-up"
          value={new Date(contact.followUpAt).toLocaleDateString()}
          danger={new Date(contact.followUpAt) < new Date()}
        />
      )}
      {contact.lastContactedAt && <InfoRow label="Last contact" value={new Date(contact.lastContactedAt).toLocaleString()} />}
      {contact.aiScore !== null && <InfoRow label="AI score" value={String(contact.aiScore)} />}
      {contact.notes && (
        <div style={S.infoRow}>
          <span style={S.infoLabel}>Notes</span>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 14 }}>{contact.notes}</p>
        </div>
      )}
      {contact.accessibilityNotes && (
        <div style={S.infoRow}>
          <span style={S.infoLabel}>Accessibility</span>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 14 }}>{contact.accessibilityNotes}</p>
        </div>
      )}
      <InfoRow label="Status" value={contact.status ? 'Active' : 'Inactive'} />
      <InfoRow label="Added" value={new Date(contact.createdAt).toLocaleDateString()} />
    </div>
  );
}

function InfoRow({ label, value, link, linkLabel, danger }: {
  label: string; value: string; link?: string; linkLabel?: string; danger?: boolean;
}) {
  return (
    <div style={S.infoRow}>
      <span style={S.infoLabel}>{label}</span>
      <span style={{ fontSize: 14, color: danger ? '#dc2626' : undefined }}>
        {value}
        {link && <a href={link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--color-primary)', marginLeft: 8 }}>{linkLabel}</a>}
      </span>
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

  async function handleHardDelete() {
    confirmDialog({
      message: t('addressBook.detail.hardDeleteConfirm'),
      header: t('addressBook.detail.hardDeleteHeader'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        try {
          await hardDeleteContact(id);
          router.push('/address-book');
        } catch {
          toast.current?.show({ severity: 'error', summary: t('addressBook.detail.hardDeleteFailed'), life: 3000 });
        }
      },
    });
  }

  if (error) return <p style={{ color: '#dc2626', padding: 24 }}>{error}</p>;
  if (!contact) return <p style={{ padding: 24, color: 'var(--color-muted)' }}>{t('addressBook.loading')}</p>;

  const fullName = `${contact.firstName} ${contact.lastName}`;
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
    { key: 'overview', label: t('addressBook.detail.tabOverview'), icon: 'pi-user' },
    { key: 'comms', label: t('addressBook.detail.tabActivity'), icon: 'pi-history' },
    { key: 'relationships', label: t('addressBook.detail.tabRelationships'), icon: 'pi-share-alt' },
    { key: 'compose', label: t('addressBook.detail.tabCompose'), icon: 'pi-send' },
    { key: 'duplicates', label: t('addressBook.detail.tabDuplicates'), icon: 'pi-copy' },
  ];

  return (
    <main style={{ maxWidth: 860, margin: '0 auto', padding: '24px 24px 64px' }}>
      <Toast ref={toast} />
      <ConfirmDialog />

      <p style={{ margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/address-book">{t('addressBook.title')}</Link> / {fullName}
      </p>

      {/* Header */}
      <div style={S.header}>
        {/* Avatar wrapped in completeness ring */}
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <CompletenessRing value={pct} size={82} />
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
            <Avatar hash={contact.gravatarHash} name={fullName} size={56} />
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: '0 0 2px', fontSize: 22, fontWeight: 700 }}>{fullName}</h1>
          {contact.organization && <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 14 }}>{contact.organization}</p>}
          {contact.jobCt && <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 13 }}>{contact.jobCt}</p>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Button label={t('addressBook.edit')} icon="pi pi-pencil" size="small" severity="secondary" outlined onClick={() => router.push(`/address-book/${id}/edit`)} />
          <a href={vcardUrl(id)} download={`${contact.firstName}_${contact.lastName}.vcf`} style={{ textDecoration: 'none' }}>
            <Button label={t('addressBook.detail.vcard')} icon="pi pi-download" size="small" severity="secondary" outlined />
          </a>
          <Button icon="pi pi-qrcode" size="small" severity="secondary" outlined onClick={() => setShowQr(true)} tooltip={t('addressBook.detail.qrCode')} />
          <Button icon="pi pi-trash" size="small" severity="danger" text onClick={handleSoftDelete} tooltip={t('addressBook.delete')} />
          <Button icon="pi pi-ban" size="small" severity="danger" text onClick={handleHardDelete} tooltip={t('addressBook.detail.hardDeleteTooltip')} />
        </div>
      </div>

      {/* ── Mini stat cards ── */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        {[
          {
            label: t('addressBook.detail.statCompleteness'),
            value: `${pct}%`,
            icon: 'pi-chart-pie',
            color: compColor(pct),
          },
          {
            label: t('addressBook.detail.statAiScore'),
            value: contact.aiScore !== null ? String(Math.round(contact.aiScore as number)) : '—',
            icon: 'pi-sparkles',
            color: '#2563eb',
          },
          {
            label: t('addressBook.detail.statLastContact'),
            value: contact.lastContactedAt ? new Date(contact.lastContactedAt).toLocaleDateString() : '—',
            icon: 'pi-clock',
            color: 'var(--color-muted)',
          },
          {
            label: t('addressBook.detail.statStatus'),
            value: contact.status ? t('addressBook.detail.statStatusActive') : t('addressBook.detail.statStatusInactive'),
            icon: 'pi-circle-fill',
            color: contact.status ? '#22c55e' : '#94a3b8',
          },
        ].map(({ label, value, icon, color }) => (
          <div key={label} style={{
            flex: '1 1 120px', minWidth: 100,
            border: '1px solid var(--color-border)', borderRadius: 8,
            padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 4,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color }}>
              <i className={`pi ${icon}`} style={{ fontSize: 12 }} />
              <span style={{ fontSize: 11, fontWeight: 500 }}>{label}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={S.tabs}>
        {TABS.map((t) => (
          <button key={t.key} type="button" style={tab === t.key ? S.tabActive : S.tab} onClick={() => setTab(t.key)}>
            <i className={`pi ${t.icon}`} style={{ marginRight: 6, fontSize: 12 }} />{t.label}
          </button>
        ))}
      </div>

      <div style={{ paddingTop: 16 }}>
        {tab === 'overview' && <OverviewTab contact={contact} onRefresh={fetchContact} />}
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

// ─── Styles ──────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  header: { display: 'flex', alignItems: 'flex-start', gap: 20, marginBottom: 24, paddingBottom: 20, borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' },
  tabs: { display: 'flex', gap: 0, borderBottom: '2px solid var(--color-border)' },
  tab: { background: 'none', border: 'none', borderBottom: '2px solid transparent', marginBottom: -2, padding: '8px 14px', fontSize: 13, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive: { background: 'none', border: 'none', borderBottom: '2px solid var(--color-primary)', marginBottom: -2, padding: '8px 14px', fontSize: 13, cursor: 'pointer', fontWeight: 600, color: 'var(--color-primary)' },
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
