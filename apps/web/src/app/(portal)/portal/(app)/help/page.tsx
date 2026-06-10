'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Badge } from '@/components/portal/ui/Badge';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { FaqAccordion } from './components/FaqAccordion';
import { NewTicketModal } from './components/NewTicketModal';
import { TicketDrawer } from './components/TicketDrawer';
import type { FaqDto, TicketDto, TicketDetailDto } from '@/server/services/portal-help.service';
import type { BadgeVariant } from '@/components/portal/ui/Badge';

function statusVariant(status: string): BadgeVariant {
  switch (status.toUpperCase()) {
    case 'OPEN': return 'primary';
    case 'IN_PROGRESS': return 'warning';
    case 'RESOLVED': return 'success';
    case 'CLOSED': return 'neutral';
    default: return 'neutral';
  }
}

export default function HelpPage() {
  const t = useTranslations('portal.help');
  const queryClient = useQueryClient();

  const [showNewTicket, setShowNewTicket] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<TicketDetailDto | null>(null);

  const faqsQuery = useQuery({
    queryKey: ['portal', 'faqs'],
    queryFn: () => portalApi.get<{ faqs: FaqDto[] }>('/api/portal/help/faqs'),
    staleTime: 10 * 60 * 1000,
  });

  const ticketsQuery = useQuery({
    queryKey: ['portal', 'tickets'],
    queryFn: () =>
      portalApi.get<{ tickets: TicketDto[]; total: number; page: number; limit: number }>(
        '/api/portal/help/tickets',
      ),
    staleTime: 60 * 1000,
  });

  async function handleViewTicket(ticket: TicketDto) {
    const res = await portalApi.get<{ ticket: TicketDetailDto }>(
      `/api/portal/help/tickets/${ticket.id}`,
    );
    setSelectedTicket(res.ticket);
  }

  function handleTicketCreated(ticket: TicketDetailDto) {
    setShowNewTicket(false);
    queryClient.invalidateQueries({ queryKey: ['portal', 'tickets'] });
    setSelectedTicket(ticket);
  }

  function handleTicketUpdated(ticket: TicketDetailDto) {
    setSelectedTicket(ticket);
    queryClient.invalidateQueries({ queryKey: ['portal', 'tickets'] });
  }

  const faqs = faqsQuery.data?.faqs ?? [];
  const tickets = ticketsQuery.data?.tickets ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32, maxWidth: 760 }}>
      {/* ── FAQ section ── */}
      <section>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h2 className="h-sec">{t('faq')}</h2>
        </div>

        {faqsQuery.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} h={56} />
            ))}
          </div>
        ) : faqs.length === 0 ? (
          <EmptyState icon="helpCircle" title="—" />
        ) : (
          <FaqAccordion faqs={faqs} />
        )}
      </section>

      {/* ── Tickets section ── */}
      <section>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h2 className="h-sec">{t('tickets')}</h2>
          <Button icon="plus" size="sm" onClick={() => setShowNewTicket(true)}>
            {t('newTicket')}
          </Button>
        </div>

        {ticketsQuery.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} h={52} />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <EmptyState
            icon="messageSquare"
            title={t('noTickets')}
            action={
              <Button size="sm" icon="plus" onClick={() => setShowNewTicket(true)}>
                {t('newTicket')}
              </Button>
            }
          />
        ) : (
          <Card pad={false}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['#', t('ticketSubject'), t('ticketCategory'), 'Status', ''].map((h, i) => (
                    <th
                      key={i}
                      style={{
                        padding: '10px 16px',
                        textAlign: 'left',
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--fg-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr
                    key={ticket.id}
                    style={{ borderBottom: '1px solid var(--border)' }}
                  >
                    <td
                      style={{
                        padding: '12px 16px',
                        fontSize: 13,
                        color: 'var(--fg-muted)',
                      }}
                    >
                      #{ticket.number}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 14, fontWeight: 500 }}>
                      {ticket.subject}
                      {ticket.unreadByBeneficiary && (
                        <span
                          style={{
                            display: 'inline-block',
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: 'var(--accent)',
                            marginLeft: 6,
                            verticalAlign: 'middle',
                          }}
                        />
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--fg-muted)' }}>
                      {ticket.categoryCt ?? '—'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <Badge variant={statusVariant(ticket.status)}>
                        {ticket.status}
                      </Badge>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleViewTicket(ticket)}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      {/* ── Modals / Drawers ── */}
      {showNewTicket && (
        <NewTicketModal
          onClose={() => setShowNewTicket(false)}
          onCreated={handleTicketCreated}
        />
      )}
      {selectedTicket && (
        <TicketDrawer
          ticket={selectedTicket}
          onClose={() => setSelectedTicket(null)}
          onUpdated={handleTicketUpdated}
        />
      )}
    </div>
  );
}
