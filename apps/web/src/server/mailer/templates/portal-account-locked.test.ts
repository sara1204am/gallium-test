import { describe, expect, it } from 'vitest';
import { renderPortalAccountLocked } from './portal-account-locked';

describe('renderPortalAccountLocked', () => {
  const base = { firstName: 'Ada', lockMinutes: 30, forgotPasswordUrl: 'https://portal/forgot', locale: 'en' as const };

  it('builds subject + text + html with greeting, lock duration and reset link', () => {
    const { subject, text, html } = renderPortalAccountLocked(base);
    expect(subject).toBe('Your account has been locked');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('locked for 30 minutes');
    expect(text).toContain('https://portal/forgot');
    expect(html).toContain('30 minutes');
    expect(html).toContain('href="https://portal/forgot"');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalAccountLocked({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
