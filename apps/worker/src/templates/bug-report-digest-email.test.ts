import { describe, it, expect } from 'vitest';
import { renderBugReportDigest, type BugReportDigestContext } from './bug-report-digest-email';

const baseCtx = (): BugReportDigestContext => ({
  weekIso: '2026-W26',
  openedThisWeek: 5,
  resolvedThisWeek: 3,
  currentlyOpen: 12,
  topRoutes: [
    { pageUrl: '/beneficiaries', count: 4 },
    { pageUrl: '', count: 1 },
  ],
  bySeverity: [
    { key: 'high', count: 2 },
    { key: 'low', count: 3 },
  ],
});

describe('renderBugReportDigest', () => {
  it('builds a subject that carries the ISO week', () => {
    const { subject } = renderBugReportDigest(baseCtx());
    expect(subject).toBe('[Gallium] Resumen semanal de bugs — semana 2026-W26');
  });

  it('renders the counts and routes into the text body', () => {
    const { text } = renderBugReportDigest(baseCtx());
    expect(text).toContain('Abiertos esta semana: 5');
    expect(text).toContain('Resueltos esta semana: 3');
    expect(text).toContain('Abiertos actualmente: 12');
    expect(text).toContain('  - /beneficiaries: 4');
    // Empty pageUrl is rendered as the em-dash placeholder.
    expect(text).toContain('  - —: 1');
    expect(text).toContain('  - high: 2');
  });

  it('renders the counts into HTML table rows', () => {
    const { html } = renderBugReportDigest(baseCtx());
    expect(html).toContain('<h1');
    expect(html).toContain('2026-W26');
    expect(html).toContain('/beneficiaries');
    // severity row
    expect(html).toMatch(/high<\/td><td[^>]*>2<\/td>/);
  });

  it('escapes HTML-significant characters in route/severity labels', () => {
    const ctx = baseCtx();
    ctx.topRoutes = [{ pageUrl: '/x?a=<b>&"c"', count: 1 }];
    ctx.bySeverity = [{ key: '<sev>', count: 1 }];
    const { html } = renderBugReportDigest(ctx);
    expect(html).toContain('&lt;b&gt;&amp;&quot;c&quot;');
    expect(html).toContain('&lt;sev&gt;');
    // No raw injected tag survives.
    expect(html).not.toContain('<b>');
  });
});
