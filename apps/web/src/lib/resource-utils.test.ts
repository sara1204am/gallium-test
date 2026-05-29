import { afterEach, describe, expect, it, vi } from 'vitest';
import { deriveFormat, formatBytes, getPopularity, isNewResource } from './resource-utils';

describe('resource-utils — formatBytes', () => {
  it('returns "—" for null', () => {
    expect(formatBytes(null)).toBe('—');
  });

  it('returns "—" for undefined', () => {
    // Real callers pass `fileSize: number | null`; guard also covers undefined.
    expect(formatBytes(undefined as unknown as null)).toBe('—');
  });

  it('formats bytes under 1 KiB without a decimal', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1023)).toBe('1023 B');
  });

  it('formats kibibytes with one decimal', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1_048_575)).toBe('1024.0 KB');
  });

  it('formats mebibytes with one decimal', () => {
    expect(formatBytes(1_048_576)).toBe('1.0 MB');
    expect(formatBytes(2_411_724)).toBe('2.3 MB');
  });

  it('formats gibibytes with one decimal', () => {
    expect(formatBytes(1_073_741_824)).toBe('1.0 GB');
    expect(formatBytes(5_368_709_120)).toBe('5.0 GB');
  });
});

describe('resource-utils — isNewResource', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is true for a date within the last 7 days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-29T12:00:00Z'));
    const threeDaysAgo = new Date('2026-05-26T12:00:00Z').toISOString();
    expect(isNewResource(threeDaysAgo)).toBe(true);
  });

  it('is false for a date older than 7 days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-29T12:00:00Z'));
    const tenDaysAgo = new Date('2026-05-19T12:00:00Z').toISOString();
    expect(isNewResource(tenDaysAgo)).toBe(false);
  });

  it('is true for "just now"', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-29T12:00:00Z'));
    expect(isNewResource(new Date('2026-05-29T12:00:00Z').toISOString())).toBe(true);
  });

  it('treats exactly 7 days old as no longer new (strict <)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-29T12:00:00Z'));
    const exactlySevenDays = new Date('2026-05-22T12:00:00Z').toISOString();
    expect(isNewResource(exactlySevenDays)).toBe(false);
  });
});

describe('resource-utils — getPopularity', () => {
  it('is 0 with no activity', () => {
    expect(getPopularity({ viewCount: 0, downloadCount: 0 })).toBe(0);
  });

  it('applies the (views*0.6 + downloads*2)/4 formula, rounded', () => {
    // (100*0.6 + 0*2)/4 = 15
    expect(getPopularity({ viewCount: 100, downloadCount: 0 })).toBe(15);
    // (0*0.6 + 10*2)/4 = 5
    expect(getPopularity({ viewCount: 0, downloadCount: 10 })).toBe(5);
    // (50*0.6 + 20*2)/4 = (30 + 40)/4 = 17.5 -> 18
    expect(getPopularity({ viewCount: 50, downloadCount: 20 })).toBe(18);
  });

  it('clamps to 100 for very popular items', () => {
    expect(getPopularity({ viewCount: 100_000, downloadCount: 100_000 })).toBe(100);
    expect(getPopularity({ viewCount: 0, downloadCount: 1000 })).toBe(100);
  });
});

describe('resource-utils — deriveFormat', () => {
  it('uppercases a filename extension', () => {
    expect(deriveFormat('report.pdf', null)).toBe('PDF');
    expect(deriveFormat('photo.PNG', null)).toBe('PNG');
    expect(deriveFormat('archive.tar', null)).toBe('TAR');
  });

  it('normalizes JPEG → JPG', () => {
    expect(deriveFormat('image.jpeg', null)).toBe('JPG');
    expect(deriveFormat('image.JPEG', null)).toBe('JPG');
  });

  it('prefers the extension over the MIME type', () => {
    expect(deriveFormat('data.csv', 'application/pdf')).toBe('CSV');
  });

  it('falls back to the MIME map when there is no usable extension', () => {
    expect(deriveFormat(null, 'application/pdf')).toBe('PDF');
    expect(deriveFormat('noext', 'image/png')).toBe('PNG');
    expect(deriveFormat('', 'image/jpeg')).toBe('JPG');
  });

  it('handles MIME types with parameters (charset)', () => {
    expect(deriveFormat(null, 'text/csv; charset=utf-8')).toBe('CSV');
  });

  it('ignores leading-dot / empty / non-alphanumeric extensions and uses MIME', () => {
    // ".gitignore" has the dot at index 0, so no usable extension -> MIME fallback.
    expect(deriveFormat('.gitignore', 'text/plain')).toBe('TXT');
    // trailing dot -> no extension -> MIME fallback
    expect(deriveFormat('file.', 'application/json')).toBe('JSON');
  });

  it('returns null when neither extension nor MIME yields a format', () => {
    expect(deriveFormat(null, null)).toBeNull();
    expect(deriveFormat('noextension', null)).toBeNull();
    expect(deriveFormat(null, 'application/x-unknown')).toBeNull();
    expect(deriveFormat('file.', null)).toBeNull();
  });
});
