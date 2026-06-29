import { describe, expect, it } from 'vitest';
import { renderBugResolved } from './bug-resolved';

const base = {
  firstName: 'Ada',
  title: 'Crash',
  description: 'desc',
  reportedAt: '2026-01-01',
};

describe('renderBugResolved', () => {
  it('builds subject + greeting + summary', () => {
    const { subject, text, html } = renderBugResolved(base);
    expect(subject).toBe('[Gallium] Bug resuelto: Crash');
    expect(text).toContain('Hola Ada,');
    expect(text).toContain('- Título: Crash');
    expect(html).toContain('Hola Ada,');
  });

  it('uses a bare greeting when firstName is null', () => {
    expect(renderBugResolved({ ...base, firstName: null }).text).toContain('Hola,');
  });

  it('includes the admin note only when present', () => {
    expect(renderBugResolved(base).text).not.toContain('Nota del equipo');
    const withNote = renderBugResolved({ ...base, adminNote: 'fixed in v2' });
    expect(withNote.text).toContain('Nota del equipo: fixed in v2');
    expect(withNote.html).toContain('fixed in v2');
  });

  it('escapes HTML in title/description/note', () => {
    const { html } = renderBugResolved({ ...base, title: '<b>', description: 'a & b', adminNote: '<i>' });
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('&lt;i&gt;');
  });
});
