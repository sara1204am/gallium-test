// Tests for the worker-side report-settings accessor (reports/settings.ts).
//
// Prisma + the shared mapper are mocked. The module keeps a 15s TTL cache, so
// we resetModules between cases that need a fresh cache and use fake timers to
// exercise the cache-hit path.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

const findFirst = vi.fn();
vi.mock('../prisma', () => ({ prisma: { reportSettings: { findFirst } } }));

const DEFAULTS = {
  pkiOrgName: 'Default Org',
  pkiCountry: 'US',
  cacheTtlSeconds: 60,
  jobTimeoutMs: 30_000,
  maxJobRetries: 3,
};
const mapReportSettingsRow = vi.fn();
vi.mock('@ga10/shared/reports/settings', () => ({
  REPORT_SETTINGS_DEFAULTS: DEFAULTS,
  mapReportSettingsRow,
}));

describe('getReportSettings', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete process.env.PKI_ORG_NAME;
    delete process.env.PKI_COUNTRY;
    delete process.env.REPORT_CACHE_TTL;
    delete process.env.REPORT_JOB_TIMEOUT_MS;
    delete process.env.MAX_JOB_RETRIES;
  });
  afterEach(() => vi.useRealTimers());

  it('maps a DB row when one exists', async () => {
    findFirst.mockResolvedValue({ id: 'row' });
    mapReportSettingsRow.mockReturnValue({ ...DEFAULTS, pkiOrgName: 'From DB' });
    const { getReportSettings } = await import('./settings');
    const v = await getReportSettings();
    expect(v.pkiOrgName).toBe('From DB');
    expect(mapReportSettingsRow).toHaveBeenCalledWith({ id: 'row' });
  });

  it('falls back to env defaults when no row exists, overriding from env vars', async () => {
    findFirst.mockResolvedValue(null);
    process.env.PKI_ORG_NAME = 'Env Org';
    process.env.PKI_COUNTRY = 'spain'; // upper-cased + sliced to 2
    process.env.REPORT_CACHE_TTL = '120';
    process.env.MAX_JOB_RETRIES = 'not-a-number'; // → falls back to default
    const { getReportSettings } = await import('./settings');
    const v = await getReportSettings();
    expect(v.pkiOrgName).toBe('Env Org');
    expect(v.pkiCountry).toBe('SP');
    expect(v.cacheTtlSeconds).toBe(120);
    expect(v.maxJobRetries).toBe(3);
    expect(mapReportSettingsRow).not.toHaveBeenCalled();
  });

  it('uses bare defaults when env vars are unset', async () => {
    findFirst.mockResolvedValue(null);
    const { getReportSettings } = await import('./settings');
    const v = await getReportSettings();
    expect(v.pkiOrgName).toBe('Default Org');
    expect(v.pkiCountry).toBe('US');
    expect(v.jobTimeoutMs).toBe(30_000);
  });

  it('serves the cached value within the TTL (no second DB query)', async () => {
    findFirst.mockResolvedValue(null);
    const { getReportSettings } = await import('./settings');
    await getReportSettings();
    await getReportSettings();
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('re-queries once the TTL has elapsed', async () => {
    vi.useFakeTimers();
    findFirst.mockResolvedValue(null);
    const { getReportSettings } = await import('./settings');
    await getReportSettings();
    vi.advanceTimersByTime(15_001);
    await getReportSettings();
    expect(findFirst).toHaveBeenCalledTimes(2);
  });
});
