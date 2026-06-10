'use client';

import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Drawer } from '@/components/portal/ui/Drawer';
import { Badge } from '@/components/portal/ui/Badge';
import { Button } from '@/components/portal/ui/Button';
import { Textarea } from '@/components/portal/ui/Textarea';
import { Field } from '@/components/portal/ui/Field';
import type { BadgeVariant } from '@/components/portal/ui/Badge';
import type { TicketDetailDto, MessageDto } from '@/server/services/portal-help.service';

interface TicketDrawerProps {
  ticket: TicketDetailDto;
  onClose: () => void;
  onUpdated: (ticket: TicketDetailDto) => void;
}

function statusVariant(status: string): BadgeVariant {
  switch (status.toUpperCase()) {
    case 'OPEN': return 'primary';
    case 'IN_PROGRESS': return 'warning';
    case 'RESOLVED': return 'success';
    case 'CLOSED': return 'neutral';
    default: return 'neutral';
  }
}

function statusLabel(status: string, t: (k: string) => string): string {
  switch (status.toUpperCase()) {
    case 'OPEN': return t('status.open');
    case 'IN_PROGRESS': return t('status.in_progress');
    case 'RESOLVED': return t('status.resolved');
    case 'CLOSED': return t('status.closed');
    default: return status;
  }
}

function MessageBubble({ message }: { message: MessageDto }) {
  const isBeneficiary = message.authorType === 'beneficiary';
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: isBeneficiary ? 'flex-end' : 'flex-start',
        marginBottom: 12,
      }}
    >
      <div
        style={{
          maxWidth: '80%',
          padding: '10px 14px',
          borderRadius: 12,
          background: isBeneficiary ? 'var(--accent)' : 'var(--surface-2)',
          color: isBeneficiary ? 'var(--on-accent)' : 'var(--fg)',
          fontSize: 14,
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
        }}
      >
        {message.body}
      </div>
      <span style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 4 }}>
        {message.authorName && !isBeneficiary ? `${message.authorName} · ` : ''}
        {new Date(message.createdAt).toLocaleString()}
      </span>
    </div>
  );
}

export function TicketDrawer({ ticket, onClose, onUpdated }: TicketDrawerProps) {
  const t = useTranslations('portal.help');
  const [messages, setMessages] = useState<MessageDto[]>(ticket.messages);
  const [status, setStatus] = useState(ticket.status);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isClosed = status === 'CLOSED';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function handleReply() {
    if (!reply.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await portalApi.post<{ message: MessageDto }>(
        `/api/portal/help/tickets/${ticket.id}/reply`,
        { body: reply.trim() },
      );
      setMessages((prev) => [...prev, res.message]);
      setReply('');
      onUpdated({ ...ticket, messages: [...messages, res.message], status });
    } catch (err) {
      setError(err instanceof PortalApiError ? err.code : 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleClose() {
    setClosing(true);
    setError(null);
    try {
      await portalApi.post(`/api/portal/help/tickets/${ticket.id}/close`);
      setStatus('CLOSED');
      onUpdated({ ...ticket, messages, status: 'CLOSED' });
    } catch (err) {
      setError(err instanceof PortalApiError ? err.code : 'error');
    } finally {
      setClosing(false);
    }
  }

  return (
    <Drawer
      title={
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          #{ticket.number} {ticket.subject}
          <Badge variant={statusVariant(status)}>{statusLabel(status, t)}</Badge>
        </span>
      }
      onClose={onClose}
      width={480}
      footer={
        !isClosed ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 20px' }}>
            <Field htmlFor="ticket-reply">
              <Textarea
                id="ticket-reply"
                rows={3}
                maxLength={5000}
                placeholder={t('ticketReply')}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
            </Field>
            {error && (
              <p style={{ color: 'var(--danger)', fontSize: 12 }}>{error}</p>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button
                variant="danger-soft"
                size="sm"
                onClick={handleClose}
                loading={closing}
                disabled={sending}
              >
                {t('ticketClose')}
              </Button>
              <Button
                size="sm"
                onClick={handleReply}
                loading={sending}
                disabled={!reply.trim() || closing}
                icon="send"
              >
                {t('ticketSend')}
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        {messages.length === 0 ? (
          <p style={{ color: 'var(--fg-muted)', textAlign: 'center', marginTop: 40, fontSize: 14 }}>
            —
          </p>
        ) : (
          messages.map((m) => <MessageBubble key={m.id} message={m} />)
        )}
        <div ref={messagesEndRef} />
      </div>
    </Drawer>
  );
}
