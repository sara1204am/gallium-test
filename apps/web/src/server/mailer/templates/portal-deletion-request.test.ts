import { describe, expect, it } from 'vitest';
import { renderPortalDeletionRequest } from './portal-deletion-request';

describe('renderPortalDeletionRequest', () => {
  const base = { firstName: 'Ada', deletionDate: '2026-07-01', locale: 'en' as const };

  it('builds subject + text + html with the scheduled deletion date', () => {
    const { subject, text, html } = renderPortalDeletionRequest(base);
    expect(subject).toBe('Your account deletion request has been received');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('permanently deleted on 2026-07-01');
    expect(html).toContain('2026-07-01');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalDeletionRequest({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
