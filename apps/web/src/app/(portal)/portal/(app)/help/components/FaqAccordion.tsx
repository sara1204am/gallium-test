'use client';

import { useState } from 'react';
import { Icon } from '@/components/portal/ui/Icon';
import { Card } from '@/components/portal/ui/Card';
import type { FaqDto } from '@/server/services/portal-help.service';

interface FaqAccordionProps {
  faqs: FaqDto[];
}

interface CategoryGroup {
  categoryCt: string | null;
  items: FaqDto[];
}

function groupByCategory(faqs: FaqDto[]): CategoryGroup[] {
  const map = new Map<string, FaqDto[]>();
  for (const faq of faqs) {
    const key = faq.categoryCt ?? '';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(faq);
  }
  return Array.from(map.entries()).map(([categoryCt, items]) => ({
    categoryCt: categoryCt || null,
    items,
  }));
}

function FaqItem({ faq }: { faq: FaqDto }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          padding: '14px 0',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          gap: 12,
          color: 'var(--fg)',
          fontSize: 15,
          fontWeight: 500,
        }}
        aria-expanded={open}
      >
        <span>{faq.question}</span>
        <Icon name={open ? 'chevUp' : 'chevDown'} size={16} />
      </button>
      {open && (
        <div
          style={{
            paddingBottom: 16,
            color: 'var(--fg-muted)',
            fontSize: 14,
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
          }}
        >
          {faq.answer}
        </div>
      )}
    </div>
  );
}

export function FaqAccordion({ faqs }: FaqAccordionProps) {
  const groups = groupByCategory(faqs);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {groups.map((group) => (
        <Card key={group.categoryCt ?? '__uncategorized__'}>
          {group.categoryCt && (
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--fg-muted)',
                marginBottom: 4,
              }}
            >
              {group.categoryCt}
            </div>
          )}
          {group.items.map((faq) => (
            <FaqItem key={faq.id} faq={faq} />
          ))}
        </Card>
      ))}
    </div>
  );
}
