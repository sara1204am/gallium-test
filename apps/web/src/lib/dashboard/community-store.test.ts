// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { loadCommunity, shareWidget, incrementUses } from './community-store';
import type { AiWidgetSpec } from '@ga10/shared';

const CKEY = 'gallium.community.v1';

beforeEach(() => {
  window.localStorage.clear();
});

describe('loadCommunity', () => {
  it('seeds 4 prototype widgets on first read and persists them', () => {
    const list = loadCommunity();
    expect(list).toHaveLength(4);
    expect(window.localStorage.getItem(CKEY)).not.toBeNull();
  });

  it('returns the persisted catalog on subsequent reads', () => {
    loadCommunity();
    window.localStorage.setItem(CKEY, JSON.stringify([{ id: 'only' }]));
    expect(loadCommunity()).toEqual([{ id: 'only' }]);
  });

  it('re-seeds when stored JSON is corrupt', () => {
    window.localStorage.setItem(CKEY, '{not json');
    expect(loadCommunity()).toHaveLength(4);
  });
});

describe('shareWidget', () => {
  it('prepends a new entry derived from the spec', () => {
    const spec: AiWidgetSpec = { title: 'My widget', viz: 'metric', tone: 'green', icon: 'pi-chart-bar' };
    const entry = shareWidget(spec, 'Me');
    expect(entry.name).toBe('My widget');
    expect(entry.author).toBe('Me');
    expect(entry.authorTone).toBe('green');
    expect(entry.uses).toBe(1);
    expect(loadCommunity()[0]?.id).toBe(entry.id);
  });

  it('defaults authorTone to blue when the spec has no tone', () => {
    const spec = { title: 'T', viz: 'metric' } as AiWidgetSpec;
    expect(shareWidget(spec, 'X').authorTone).toBe('blue');
  });
});

describe('incrementUses', () => {
  it('bumps the matching widget usage count', () => {
    const before = loadCommunity();
    const target = before[0]!;
    const after = incrementUses(target.id);
    const updated = after.find((c) => c.id === target.id)!;
    expect(updated.uses).toBe(target.uses + 1);
  });

  it('leaves the list unchanged when the id is unknown', () => {
    const before = loadCommunity();
    const after = incrementUses('nope');
    expect(after).toEqual(before);
  });
});
