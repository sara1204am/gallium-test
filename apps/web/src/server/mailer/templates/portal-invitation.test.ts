import { describe, expect, it } from 'vitest';
import { renderPortalInvitation } from './portal-invitation';

describe('renderPortalInvitation', () => {
  const base = { firstName: 'Ada', signupUrl: 'https://portal/signup?invitation=X', expiresDays: 7, locale: 'en' as const };

  it('builds subject + text + html with signup link and expiry', () => {
    const { subject, text, html } = renderPortalInvitation(base);
    expect(subject).toBe("You've been invited to the beneficiary portal");
    expect(text).toContain('Hi Ada,');
    expect(text).toContain('expires in 7 days');
    expect(text).toContain('https://portal/signup?invitation=X');
    expect(html).toContain('7 days');
    expect(html).toContain('href="https://portal/signup?invitation=X"');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderPortalInvitation({ ...base, firstName: null }).text).toContain('Hi,');
  });
});
