// Shared consent helpers: language catalog, date formatting, HTML sanitization.
import DOMPurify from 'isomorphic-dompurify';

export type LangInfo = { label: string; flag: string };

// Canonical language set (prototype Appendix B). Subjects pick one at acceptance.
export const CONSENT_LANGS: Record<string, LangInfo> = {
  en: { label: 'English', flag: '🇬🇧' },
  es: { label: 'Spanish', flag: '🇪🇸' },
  fr: { label: 'French', flag: '🇫🇷' },
  de: { label: 'German', flag: '🇩🇪' },
  pt: { label: 'Portuguese', flag: '🇵🇹' },
  it: { label: 'Italian', flag: '🇮🇹' },
};

export function langInfo(lang: string): LangInfo {
  return CONSENT_LANGS[lang] ?? { label: lang, flag: '🏳️' };
}

export function langOptions(): Array<{ value: string; label: string; flag: string }> {
  return Object.entries(CONSENT_LANGS).map(([value, v]) => ({ value, label: v.label, flag: v.flag }));
}

// Allow-list HTML produced by the WYSIWYG / AI so it can be rendered safely.
const ALLOWED_TAGS = ['h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'a', 'br'];
const ALLOWED_ATTR = ['href', 'target', 'rel'];

export function sanitizeConsentHtml(html: string): string {
  return DOMPurify.sanitize(html ?? '', { ALLOWED_TAGS, ALLOWED_ATTR });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fmtDate(iso)} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

// Plain-text word count of HTML content (for the editor footer + validation).
export function htmlWordCount(html: string): number {
  return (html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function htmlTextLength(html: string): number {
  return (html ?? '').replace(/<[^>]+>/g, '').trim().length;
}

// Increment trailing numeric suffix: "subject-3.0" -> "subject-3.1".
export function bumpVersionId(versionId: string): string {
  const m = versionId.match(/^(.*?)(\d+)$/);
  if (!m) return `${versionId}.1`;
  return (m[1] ?? '') + String(Number.parseInt(m[2] ?? '0', 10) + 1);
}
