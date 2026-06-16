'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Badge } from '@/components/portal/ui/Badge';
import { Drawer } from '@/components/portal/ui/Drawer';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { Icon } from '@/components/portal/ui/Icon';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface CalendarEvent {
  id: string;
  title: string;
  type: string;
  source: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  description: string | null;
  createdAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function eventBadgeVariant(type: string): 'primary' | 'warning' | 'info' {
  switch (type) {
    case 'appointment': return 'primary';
    case 'deadline': return 'warning';
    case 'event': return 'info';
    default: return 'info';
  }
}

function formatDate(iso: string, locale?: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatTime(iso: string, locale?: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isMidnight(iso: string): boolean {
  const d = new Date(iso);
  return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0;
}

/** Group events by 'YYYY-MM' for display. */
function groupByMonth(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const key = ev.startsAt.slice(0, 7); // 'YYYY-MM'
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(ev);
  }
  return map;
}

function monthLabel(key: string): string {
  const parts = key.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function startOfMonth(year: number, month: number): Date {
  return new Date(year, month, 1, 0, 0, 0, 0);
}

function endOfMonth(year: number, month: number): Date {
  return new Date(year, month + 1, 0, 23, 59, 59, 999);
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function PortalCalendarPage() {
  const t = useTranslations('portal.calendar');
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-based

  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  const from = startOfMonth(year, month);
  const to = endOfMonth(year, month);

  const { data: events, isLoading } = useQuery({
    queryKey: ['portal-calendar', year, month],
    queryFn: () =>
      portalApi.get<CalendarEvent[]>('/api/portal/calendar', {
        query: {
          from: from.toISOString(),
          to: to.toISOString(),
        },
      }),
  });

  const currentMonthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const handlePrev = () => {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const grouped = groupByMonth(events ?? []);

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          marginBottom: 28,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--fg-primary)', margin: 0 }}>
          {t('title')}
        </h1>
      </div>

      {/* Month navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Previous month"
          style={{
            background: 'none',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-md)',
            cursor: 'pointer',
            padding: '6px 10px',
            display: 'flex',
            alignItems: 'center',
            color: 'var(--fg-secondary)',
          }}
        >
          <Icon name="chevronLeft" size={16} />
        </button>
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--fg-primary)', minWidth: 160, textAlign: 'center' }}>
          {currentMonthLabel}
        </span>
        <button
          type="button"
          onClick={handleNext}
          aria-label="Next month"
          style={{
            background: 'none',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-md)',
            cursor: 'pointer',
            padding: '6px 10px',
            display: 'flex',
            alignItems: 'center',
            color: 'var(--fg-secondary)',
          }}
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>

      {/* Content */}
      {isLoading ? (
        <CalendarSkeleton />
      ) : (events ?? []).length === 0 ? (
        <EmptyState icon="calendar" title={t('noEvents')} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          {[...grouped.entries()].map(([key, monthEvents]) => (
            <div key={key}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fg-tertiary)',
                  textTransform: 'uppercase',
                  letterSpacing: 0.8,
                  marginBottom: 12,
                }}
              >
                {monthLabel(key)}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {monthEvents.map((ev) => (
                  <EventRow
                    key={ev.id}
                    event={ev}
                    typeLabel={t(ev.type as 'appointment' | 'deadline' | 'event')}
                    allDayLabel={t('allDay')}
                    onClick={() => setSelectedEvent(ev)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail drawer */}
      {selectedEvent && (
        <EventDrawer
          event={selectedEvent}
          typeLabel={t(selectedEvent.type as 'appointment' | 'deadline' | 'event')}
          allDayLabel={t('allDay')}
          onClose={() => setSelectedEvent(null)}
        />
      )}
    </div>
  );
}

// ── EventRow ───────────────────────────────────────────────────────────────────

function EventRow({
  event,
  typeLabel,
  allDayLabel,
  onClick,
}: {
  event: CalendarEvent;
  typeLabel: string;
  allDayLabel: string;
  onClick: () => void;
}) {
  const allDay = isMidnight(event.startsAt) && (!event.endsAt || isMidnight(event.endsAt));
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        padding: '12px 16px',
        borderRadius: 'var(--r-md)',
        border: '1px solid var(--border)',
        cursor: 'pointer',
        background: 'var(--surface)',
        transition: 'background 120ms',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLDivElement).style.background = 'var(--surface-raised)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLDivElement).style.background = 'var(--surface)';
      }}
    >
      {/* Date block */}
      <div
        style={{
          minWidth: 48,
          textAlign: 'center',
          flexShrink: 0,
        }}
      >
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--primary)', lineHeight: 1 }}>
          {new Date(event.startsAt).getDate()}
        </div>
        <div style={{ fontSize: 11, color: 'var(--fg-tertiary)', textTransform: 'uppercase' }}>
          {new Date(event.startsAt).toLocaleDateString(undefined, { month: 'short' })}
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Badge variant={eventBadgeVariant(event.type)}>{typeLabel}</Badge>
        </div>
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--fg-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            marginBottom: 4,
          }}
        >
          {event.title}
        </div>
        <div style={{ fontSize: 12, color: 'var(--fg-tertiary)' }}>
          {allDay ? allDayLabel : formatTime(event.startsAt)}
          {event.location ? ` · ${event.location}` : ''}
        </div>
        {event.description && (
          <div
            style={{
              fontSize: 13,
              color: 'var(--fg-secondary)',
              marginTop: 4,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {event.description}
          </div>
        )}
      </div>
    </div>
  );
}

// ── EventDrawer ────────────────────────────────────────────────────────────────

function EventDrawer({
  event,
  typeLabel,
  allDayLabel,
  onClose,
}: {
  event: CalendarEvent;
  typeLabel: string;
  allDayLabel: string;
  onClose: () => void;
}) {
  const allDay = isMidnight(event.startsAt) && (!event.endsAt || isMidnight(event.endsAt));
  return (
    <Drawer title={event.title} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Badge */}
        <Badge variant={eventBadgeVariant(event.type)}>{typeLabel}</Badge>

        {/* Date & time */}
        <DetailRow icon="calendar" label={formatDate(event.startsAt)} />
        {!allDay && <DetailRow icon="clock" label={formatTime(event.startsAt)} />}
        {allDay && <DetailRow icon="clock" label={allDayLabel} />}
        {event.endsAt && !allDay && (
          <DetailRow icon="arrowRight" label={`→ ${formatTime(event.endsAt)}`} />
        )}

        {/* Location */}
        {event.location && <DetailRow icon="mapPin" label={event.location} />}

        {/* Description */}
        {event.description && (
          <p
            style={{
              fontSize: 14,
              color: 'var(--fg-secondary)',
              lineHeight: 1.7,
              margin: 0,
            }}
          >
            {event.description}
          </p>
        )}
      </div>
    </Drawer>
  );
}

function DetailRow({ icon, label }: { icon: string; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Icon name={icon} size={15} color="var(--fg-tertiary)" />
      <span style={{ fontSize: 14, color: 'var(--fg-secondary)' }}>{label}</span>
    </div>
  );
}

// ── Skeleton ───────────────────────────────────────────────────────────────────

function CalendarSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          style={{
            padding: '12px 16px',
            borderRadius: 'var(--r-md)',
            border: '1px solid var(--border)',
            display: 'flex',
            gap: 12,
            alignItems: 'center',
          }}
        >
          <Skeleton w={48} h={48} r={8} />
          <div style={{ flex: 1 }}>
            <Skeleton h={14} w="60%" style={{ marginBottom: 8 }} />
            <Skeleton h={12} w="40%" />
          </div>
        </div>
      ))}
    </div>
  );
}
