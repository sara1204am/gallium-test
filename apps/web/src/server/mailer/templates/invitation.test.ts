import { describe, expect, it } from 'vitest';
import { renderInvitation } from './invitation';

describe('renderInvitation', () => {
  const base = { inviterName: 'Ada', inviteUrl: 'https://app/accept?t=1', expiresHours: 48 };

  it('builds subject + text + html with inviter and link', () => {
    const { subject, text, html } = renderInvitation(base);
    expect(subject).toBe('You have been invited to Gallium');
    expect(text).toContain('by Ada');
    expect(text).toContain('expires in 48 hours');
    expect(text).toContain('https://app/accept?t=1');
    expect(html).toContain('by Ada');
    expect(html).toContain('href="https://app/accept?t=1"');
    expect(html).toContain('48 hours');
  });

  it('falls back to a generic inviter when inviterName is null', () => {
    const { text, html } = renderInvitation({ ...base, inviterName: null });
    expect(text).toContain('by a Gallium administrator');
    expect(html).toContain('by a Gallium administrator');
  });
});
