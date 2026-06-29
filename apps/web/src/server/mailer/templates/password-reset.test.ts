import { describe, expect, it } from 'vitest';
import { renderPasswordReset } from './password-reset';

describe('renderPasswordReset', () => {
  const base = { userFirstName: 'Ada', resetUrl: 'https://app/reset?t=1', expiresMinutes: 60, requestIp: '1.2.3.4' };

  it('builds subject + text + html with greeting, link, expiry and IP', () => {
    const { subject, text, html } = renderPasswordReset(base);
    expect(subject).toBe('Reset your Gallium password');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('within 60 minutes');
    expect(text).toContain('https://app/reset?t=1');
    expect(text).toContain('Request origin: 1.2.3.4.');
    expect(html).toContain('href="https://app/reset?t=1"');
    expect(html).toContain('<code>1.2.3.4</code>');
  });

  it('uses a bare greeting when userFirstName is null', () => {
    expect(renderPasswordReset({ ...base, userFirstName: null }).text).toContain('Hi,');
  });
});
