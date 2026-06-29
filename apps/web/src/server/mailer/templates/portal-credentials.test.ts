import { describe, expect, it } from 'vitest';
import { renderPortalCredentials } from './portal-credentials';

describe('renderPortalCredentials', () => {
  const base = {
    firstName: 'Ada',
    username: 'ada',
    temporaryPassword: 'Sup3r!Pass',
    loginUrl: 'https://portal/login',
    locale: 'en' as const,
  };

  it('builds subject + text + html with credentials and login link', () => {
    const { subject, text, html } = renderPortalCredentials(base);
    expect(subject).toBe('Your beneficiary portal account is ready');
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('Username: ada');
    expect(text).toContain('Temporary password: Sup3r!Pass');
    expect(text).toContain('https://portal/login');
    expect(html).toContain('ada');
    expect(html).toContain('Sup3r!Pass');
    expect(html).toContain('href="https://portal/login"');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalCredentials({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
