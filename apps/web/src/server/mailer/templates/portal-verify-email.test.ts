import { describe, expect, it } from 'vitest';
import { renderPortalVerifyEmail } from './portal-verify-email';

describe('renderPortalVerifyEmail', () => {
  const base = { firstName: 'Ada', verifyUrl: 'https://portal/verify?t=1', code: 'ABC123', expiresHours: 24, locale: 'en' as const };

  it('builds subject + text + html with verify link, code and expiry', () => {
    const { subject, text, html } = renderPortalVerifyEmail(base);
    expect(subject).toBe('Verify your email');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('expires in 24 hours');
    expect(text).toContain('https://portal/verify?t=1');
    expect(text).toContain('Your verification code: ABC123');
    expect(html).toContain('href="https://portal/verify?t=1"');
    expect(html).toContain('ABC123');
    expect(html).toContain('24 hours');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalVerifyEmail({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
