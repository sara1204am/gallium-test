import { describe, expect, it } from 'vitest';
import { renderBugAssigned } from './bug-assigned';

const base = {
  title: 'Crash on save',
  description: 'It crashes',
  severity: 'high',
  pageUrl: 'https://app/x',
  deepLink: 'https://admin/bugs/1',
  assignedByFirstName: 'Ada',
  assignedByLastName: 'Lovelace',
};

describe('renderBugAssigned', () => {
  it('builds subject + text + html with the assigner name', () => {
    const { subject, text, html } = renderBugAssigned(base);
    expect(subject).toBe('[Gallium] Bug asignado: Crash on save');
    expect(text).toContain('Severidad: high');
    expect(text).toContain('Asignado por Ada Lovelace.');
    expect(html).toContain('Crash on save');
    expect(html).toContain('Asignado por Ada Lovelace.');
  });

  it('falls back to "un administrador" when no assigner name', () => {
    const { text } = renderBugAssigned({ ...base, assignedByFirstName: null, assignedByLastName: null });
    expect(text).toContain('Asignado por un administrador.');
  });

  it('includes steps + screenshot only when present', () => {
    const without = renderBugAssigned({ ...base, steps: null, screenshotUrl: null });
    expect(without.text).not.toContain('Pasos:');
    expect(without.html).not.toContain('Ver captura');
    const withExtra = renderBugAssigned({ ...base, steps: '1. do it', screenshotUrl: 'https://shot' });
    expect(withExtra.text).toContain('Pasos:');
    expect(withExtra.html).toContain('Ver captura de pantalla');
  });

  it('shows an em dash for a null pageUrl', () => {
    const { html } = renderBugAssigned({ ...base, pageUrl: null });
    expect(html).toContain('<td>—</td>');
  });

  it('escapes HTML in user-controlled fields', () => {
    const { html } = renderBugAssigned({ ...base, title: '<script>x</script>', description: 'a & b' });
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).not.toContain('<script>x</script>');
  });
});
