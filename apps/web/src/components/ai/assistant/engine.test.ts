import { describe, expect, it } from 'vitest';
import { buildResponse, sampleConversations, simulatedEngine, transcriptFor } from './engine';
import { DEFAULT_SETTINGS, type FeaturesEnabled } from './types';

const features: FeaturesEnabled = { ...DEFAULT_SETTINGS.featuresEnabled };
const off: FeaturesEnabled = {
  navigation: false,
  search: false,
  help: false,
  prefillBeneficiary: false,
  prefillAlert: false,
  voice: false,
};

describe('buildResponse — intent routing', () => {
  it('drafts an alert prefill card for write roles', () => {
    const r = buildResponse('Create an alert for the North office team', 'admin', features);
    expect(r.cards?.[0]).toMatchObject({ type: 'form', entity: 'alert' });
    expect((r.cards?.[0] as { dest: string }).dest).toContain('/admin/alerts/new');
  });

  it('drafts a beneficiary prefill card for write roles', () => {
    const r = buildResponse('Add a beneficiary named María López', 'editor', features);
    expect(r.cards?.[0]).toMatchObject({ type: 'form', entity: 'beneficiary' });
    expect((r.cards?.[0] as { dest: string }).dest).toContain('/beneficiaries/new');
  });

  it('returns a report card for export intents', () => {
    const r = buildResponse('export the monthly report', 'admin', features);
    expect(r.cards?.[0]).toMatchObject({ type: 'report' });
  });

  it('returns two record cards for a lookup', () => {
    const r = buildResponse('open the record for Juan Pérez', 'admin', features);
    expect(r.cards).toHaveLength(2);
    expect(r.cards?.every((c) => c.type === 'record')).toBe(true);
  });

  it('returns a navigate card for "take me to" (offices)', () => {
    // NB: "beneficiaries" contains "beneficiar", which the engine matches as a
    // prefill intent first (faithful to the prototype's branch order), so we use
    // a destination without that keyword collision.
    const r = buildResponse('take me to offices', 'admin', features);
    expect(r.cards?.[0]).toMatchObject({ type: 'navigate', dest: '/admin/offices' });
  });

  it('returns citations for help/how-to questions', () => {
    const r = buildResponse('how do I reorganise the office hierarchy?', 'admin', features);
    expect(r.citations?.length).toBeGreaterThan(0);
    expect(r.cards).toBeUndefined();
  });

  it('falls back to a default with a dashboard card', () => {
    const r = buildResponse('hello there friend', 'admin', features);
    expect(r.cards?.[0]).toMatchObject({ type: 'navigate', dest: '/' });
  });
});

describe('buildResponse — role + feature gating', () => {
  it('does not offer alert prefill to a viewer (degrades to navigation)', () => {
    const r = buildResponse('create an alert', 'viewer', features);
    expect(r.cards?.some((c) => c.type === 'form')).toBe(false);
    expect(r.cards?.[0]).toMatchObject({ type: 'navigate' });
  });

  it('does not offer prefill to a portal beneficiary', () => {
    const r = buildResponse('add a beneficiary', 'beneficiary', features);
    expect(r.cards?.some((c) => c.type === 'form')).toBe(false);
  });

  it('respects a disabled prefillAlert feature flag for write roles', () => {
    const r = buildResponse('create an alert', 'admin', off);
    expect(r.cards?.some((c) => c.type === 'form')).toBe(false);
  });

  it('omits the prefill hint from the default copy for read-only roles', () => {
    const r = buildResponse('hello', 'viewer', features);
    expect(r.text).not.toContain('prefill');
  });
});

describe('simulatedEngine + history helpers', () => {
  it('the engine adapter delegates to buildResponse', () => {
    const direct = buildResponse('take me to reports', 'admin', features);
    const viaEngine = simulatedEngine.respond({ text: 'take me to reports', role: 'admin', features });
    expect(viaEngine).toEqual(direct);
  });

  it('provides sample conversations and transcripts', () => {
    const convs = sampleConversations();
    expect(convs.length).toBeGreaterThan(0);
    let n = 0;
    const t = transcriptFor(convs[0]?.id ?? 'c1', () => `m${++n}`, 1_700_000_000_000);
    expect(t[0]?.role).toBe('user');
    expect(t.at(-1)?.role).toBe('assistant');
  });
});
