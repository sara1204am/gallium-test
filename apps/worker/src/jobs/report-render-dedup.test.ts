// Tests for the broadcast render-dedup coordinator (report-render-dedup.ts).
//
// Redis is the only dependency — mocked. We drive the claim/wait/publish/release
// state machine and the stable-key hashing.
import { describe, expect, it, vi, beforeEach, beforeAll } from 'vitest';

const redisGet = vi.fn();
const redisSet = vi.fn();
const redisDel = vi.fn();
vi.mock('../redis', () => ({ redis: { get: redisGet, set: redisSet, del: redisDel } }));

type Mod = typeof import('./report-render-dedup');
let renderDedupKey: Mod['renderDedupKey'];
let claimOrWaitRender: Mod['claimOrWaitRender'];
let publishRenderResult: Mod['publishRenderResult'];
let releaseRender: Mod['releaseRender'];

const result = { generatedReportId: 'g1', filePath: '/x.pdf', hash: 'abc' };

beforeAll(async () => {
  const mod = await import('./report-render-dedup');
  ({ renderDedupKey, claimOrWaitRender, publishRenderResult, releaseRender } = mod);
});

describe('renderDedupKey', () => {
  it('is stable for equal inputs and namespaced by broadcastId', () => {
    const a = renderDedupKey('b1', 'pdf', { p: 1 }, { ds: [{ x: 1 }] });
    const b = renderDedupKey('b1', 'pdf', { p: 1 }, { ds: [{ x: 1 }] });
    expect(a).toBe(b);
    expect(a.startsWith('rptbcastrender:b1:')).toBe(true);
  });

  it('differs when the broadcast, output or data differ', () => {
    const base = renderDedupKey('b1', 'pdf', null, {});
    expect(renderDedupKey('b2', 'pdf', null, {})).not.toBe(base);
    expect(renderDedupKey('b1', 'docx', null, {})).not.toBe(base);
    expect(renderDedupKey('b1', 'pdf', null, { ds: [{ x: 1 }] })).not.toBe(base);
  });
});

describe('claimOrWaitRender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('claims the render when the NX set wins', async () => {
    redisSet.mockResolvedValueOnce('OK');
    await expect(claimOrWaitRender('k')).resolves.toEqual({ mode: 'render' });
    expect(redisSet).toHaveBeenCalledWith('k', 'PENDING', 'EX', 600, 'NX');
  });

  it('reuses a finished result published by the in-flight claimer', async () => {
    redisSet.mockResolvedValueOnce(null); // claim lost
    redisGet.mockResolvedValueOnce(JSON.stringify(result));
    await expect(claimOrWaitRender('k')).resolves.toEqual({ mode: 'reuse', result });
  });

  it('reclaims when the in-flight render released the key (get → null → NX wins)', async () => {
    redisSet
      .mockResolvedValueOnce(null) // initial claim lost
      .mockResolvedValueOnce('OK'); // reclaim wins
    redisGet.mockResolvedValueOnce(null);
    await expect(claimOrWaitRender('k')).resolves.toEqual({ mode: 'render' });
  });

  it('keeps waiting on PENDING then reuses once the result lands', async () => {
    vi.useFakeTimers();
    redisSet.mockResolvedValueOnce(null); // claim lost
    redisGet
      .mockResolvedValueOnce('PENDING')
      .mockResolvedValueOnce(JSON.stringify(result));
    const p = claimOrWaitRender('k');
    await vi.advanceTimersByTimeAsync(600); // past one poll interval
    await expect(p).resolves.toEqual({ mode: 'reuse', result });
    vi.useRealTimers();
  });

  it('renders itself when the stored value is corrupt JSON', async () => {
    redisSet.mockResolvedValueOnce(null);
    redisGet.mockResolvedValueOnce('{not json');
    await expect(claimOrWaitRender('k')).resolves.toEqual({ mode: 'render' });
  });
});

describe('publishRenderResult / releaseRender', () => {
  beforeEach(() => vi.clearAllMocks());

  it('publishes the result under the key with a TTL', async () => {
    redisSet.mockResolvedValue('OK');
    await publishRenderResult('k', result);
    expect(redisSet).toHaveBeenCalledWith('k', JSON.stringify(result), 'EX', 600);
  });

  it('swallows redis errors on publish (best effort)', async () => {
    redisSet.mockRejectedValue(new Error('down'));
    await expect(publishRenderResult('k', result)).resolves.toBeUndefined();
  });

  it('deletes the key on release and swallows errors', async () => {
    redisDel.mockResolvedValueOnce(1);
    await releaseRender('k');
    expect(redisDel).toHaveBeenCalledWith('k');
    redisDel.mockRejectedValueOnce(new Error('down'));
    await expect(releaseRender('k')).resolves.toBeUndefined();
  });
});
