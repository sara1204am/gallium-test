'use client';

// Form Engine — Field detail · QA coverage tab (spec §6.4).
//
// Three progress bars (Must / Should / Nice coverage %) over the FORM_QA_RULES
// rule tiers, plus the rule lists with a per-rule "Decide" toggle. Declaring a
// rule (concrete | "none" | "auto") raises the coverage; here Decide flips the
// rule to a declared "auto" sentinel (the only thing that lowers coverage is an
// undeclared rule). This QA block is editor-local — not persisted on the wire
// (spec §6.4 note); the editor keeps it keyed by client id in `useFormSchema`.

import { useTranslations } from 'next-intl';
import { ProgressBar } from 'primereact/progressbar';
import { Button } from 'primereact/button';
import type { LeafField } from '@ga10/shared';
import {
  computeFieldCompletion,
  requiredSlots,
  type QaBlock,
  type QaTier,
} from '../qa-coverage';

const TIERS: QaTier[] = ['must', 'should', 'nice'];

export interface QaCoveragePanelProps {
  field: LeafField;
  qa: QaBlock;
  readOnly: boolean;
  onChange: (next: QaBlock) => void;
}

export function QaCoveragePanel({
  field,
  qa,
  readOnly,
  onChange,
}: QaCoveragePanelProps) {
  const t = useTranslations('formEngine.editor.qa');
  const completion = computeFieldCompletion(field.type, qa);
  const pct: Record<QaTier, number> = {
    must: completion.mustPct,
    should: completion.shouldPct,
    nice: completion.nicePct,
  };

  const decide = (tier: QaTier, slot: string) => {
    if (readOnly) return;
    onChange({ ...qa, [tier]: { ...qa[tier], [slot]: 'auto' } });
  };

  return (
    <div>
      <div className="fe-ed-qa-bars">
        {TIERS.map((tier) => (
          <div className="fe-ed-qa-bar" key={tier}>
            <div className="fe-ed-qa-bar-head">
              <span>{t(`tier.${tier}`)}</span>
              <span>{pct[tier]}%</span>
            </div>
            <ProgressBar
              value={pct[tier]}
              showValue={false}
              aria-label={t('tierPct', { tier: t(`tier.${tier}`), pct: pct[tier] })}
            />
          </div>
        ))}
      </div>

      {TIERS.map((tier) => {
        const slots = requiredSlots(field.type, tier);
        if (slots.length === 0) {
          return (
            <div className="fe-ed-qa-tier" key={tier}>
              <h4 className="fe-ed-qa-tier-title">{t(`tier.${tier}`)}</h4>
              <p className="fe-ed-field-hint">{t('exempt')}</p>
            </div>
          );
        }
        return (
          <div className="fe-ed-qa-tier" key={tier}>
            <h4 className="fe-ed-qa-tier-title">{t(`tier.${tier}`)}</h4>
            {slots.map((slot) => {
              const declared = Object.hasOwn(qa[tier], slot);
              return (
                <div
                  className={`fe-ed-qa-rule${declared ? ' is-declared' : ''}`}
                  key={slot}
                >
                  <span className="fe-ed-qa-rule-name">{slot}</span>
                  {declared ? (
                    <i
                      className="pi pi-check"
                      aria-hidden
                      style={{ color: 'var(--fe-status-ready-fg)' }}
                    />
                  ) : (
                    <Button
                      type="button"
                      label={t('decide')}
                      size="small"
                      text
                      disabled={readOnly}
                      onClick={() => decide(tier, slot)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
