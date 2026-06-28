import { describe, expect, it } from 'vitest';
import { renderPortalResetPassword } from './portal-reset-password';

describe('renderPortalResetPassword', () => {
  const base = { firstName: 'Ada', resetUrl: 'https://portal/reset?t=1', expiresMinutes: 60, requestIp: '1.2.3.4', locale: 'en' as const };

  it('builds subject + text + html with link, expiry and IP', () => {
    const { subject, text, html } = renderPortalResetPassword(base);
    expect(subject).toBe('Reset your password');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('within 60 minutes');
    expect(text).toContain('https://portal/reset?t=1');
    expect(text).toContain('Request origin: 1.2.3.4.');
    expect(html).toContain('href="https://portal/reset?t=1"');
    expect(html).toContain('<code>1.2.3.4</code>');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalResetPassword({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
