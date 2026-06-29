import { describe, expect, it } from 'vitest';
import { renderPasskeyRecovery } from './passkey-recovery';

describe('renderPasskeyRecovery', () => {
  const base = { userFirstName: 'Ada', recoveryUrl: 'https://app/recover?t=1', expiresMinutes: 30, requestIp: '1.2.3.4' };

  it('builds subject + text + html with greeting, link, expiry and IP', () => {
    const { subject, text, html } = renderPasskeyRecovery(base);
    expect(subject).toBe('Recover your Gallium account');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('within 30 minutes');
    expect(text).toContain('https://app/recover?t=1');
    expect(text).toContain('Request origin: 1.2.3.4.');
    expect(html).toContain('href="https://app/recover?t=1"');
    expect(html).toContain('<code>1.2.3.4</code>');
  });

  it('uses a bare greeting when userFirstName is null', () => {
    const { text, html } = renderPasskeyRecovery({ ...base, userFirstName: null });
    expect(text).toContain('Hi,');
    expect(html).toContain('Hi,');
  });
});
