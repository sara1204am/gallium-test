// /library/ql/[slug] — Public QuickLink page (no authentication required).
//
// This page is reachable by anyone with the link. The middleware's PUBLIC_PATHS
// list includes '/library/ql' so the Edge JWT gate is bypassed entirely.
//
// Security properties:
//   • Token is a random UUID (2¹²² entropy) — not enumerable
//   • findItemByQuickLink enforces status=published + softDelete=false
//   • Infected files are blocked (scanStatus check in getPublicViewPresignedUrl)
//   • IP rate-limit via checkQuickLinkRate (60 req/min)
//   • Presigned view URLs expire in 60 s (generated fresh on every SSR render)
//   • Access logged to library_log with IP + actionType='quick_link'
import { notFound } from 'next/navigation';
import DOMPurify from 'isomorphic-dompurify';
import { getTranslations } from 'next-intl/server';
import { buildContext } from '@/server/http/context';
import { checkQuickLinkRate } from '@/server/auth/rate-limit';
import { RateLimitError } from '@/server/http/errors';
import {
  getByQuickLink,
  getPublicViewPresignedUrl,
} from '@/server/services/library.service';
import { headers } from 'next/headers';

export const dynamic = 'force-dynamic';

// headers() is async in Next.js 15.
async function resolveIp(): Promise<string> {
  const hdrs = await headers();
  const xff = hdrs.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]?.trim() ?? 'unknown';
  return 'unknown';
}

export default async function QuickLinkPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ip = await resolveIp();
  const ctx = buildContext({ ip });
  const t = await getTranslations('dashboardPages');

  // Rate-limit before touching the DB.
  try {
    await checkQuickLinkRate(ip);
  } catch (e) {
    if (e instanceof RateLimitError) {
      return (
        <main style={styles.page}>
          <h1 style={styles.title}>{t('library.ql.rateLimitTitle')}</h1>
          <p style={styles.caption}>{t('library.ql.rateLimitMessage')}</p>
        </main>
      );
    }
    throw e;
  }

  const item = await getByQuickLink(ctx, slug).catch(() => notFound());

  const isFile = ['document', 'image', 'audio', 'video'].includes(item.type);
  const isPdf = item.fileMime === 'application/pdf';

  // Generate a short-lived presigned URL for file items. This runs server-side
  // only — the URL is embedded in the SSR'd HTML and expires in 60 s.
  let viewUrl: string | null = null;
  if (isFile) {
    viewUrl = await getPublicViewPresignedUrl(ctx, slug).catch(() => null);
  }

  const isInfected = viewUrl === null && isFile;

  return (
    <main style={styles.page}>
      <h1 style={styles.title}>{item.name}</h1>
      {item.description && <p style={styles.desc}>{item.description}</p>}

      {/* ── External link ── */}
      {item.url && item.type === 'link' && (
        <a
          href={item.url}
          style={styles.openBtn}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('library.ql.openLink')}
        </a>
      )}

      {/* ── Embedded HTML ── */}
      {item.embedCode && (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: embed code is sanitized with DOMPurify before rendering
        <div
          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(item.embedCode) }}
          style={styles.embed}
        />
      )}

      {/* ── Image ── */}
      {item.type === 'image' && viewUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={viewUrl} alt={item.name} style={styles.image} />
      )}

      {/* ── Audio ── */}
      {item.type === 'audio' && viewUrl && (
        // biome-ignore lint/a11y/useMediaCaption: user-uploaded library media has no caption track available
        <audio controls style={styles.audio}>
          <source src={viewUrl} type={item.fileMime ?? 'audio/mpeg'} />
          Your browser does not support the audio element.
        </audio>
      )}

      {/* ── Video ── */}
      {item.type === 'video' && viewUrl && (
        // biome-ignore lint/a11y/useMediaCaption: user-uploaded library media has no caption track available
        <video controls style={styles.video}>
          <source src={viewUrl} type={item.fileMime ?? 'video/mp4'} />
          Your browser does not support the video element.
        </video>
      )}

      {/* ── Document (PDF inline preview + download) ── */}
      {item.type === 'document' && viewUrl && (
        <div>
          {isPdf && (
            <iframe
              src={viewUrl}
              style={styles.pdfFrame}
              title={item.name}
            />
          )}
          <a
            href={`/api/library/ql/${encodeURIComponent(slug)}/download`}
            style={styles.downloadBtn}
            download={item.fileName ?? undefined}
          >
            {t('library.ql.download', { name: item.fileName ?? t('library.ql.defaultFileName') })}
          </a>
        </div>
      )}

      {/* ── Infected / unavailable file ── */}
      {isFile && isInfected && (
        <p style={styles.caption}>
          {t('library.ql.fileUnavailable')}
        </p>
      )}

      <p style={styles.footer}>
        {item.categoryCt && <span>{item.categoryCt} · </span>}
        {item.tags.length > 0 && <span>{item.tags.join(', ')} · </span>}
        <span>{t('library.ql.viewCount', { count: item.viewCount })}</span>
      </p>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:        { maxWidth: 760, margin: '48px auto', padding: '0 24px' },
  title:       { fontSize: 26, fontWeight: 700, margin: '0 0 10px' },
  desc:        { fontSize: 15, color: '#64748b', margin: '0 0 24px' },
  openBtn:     { display: 'inline-block', background: '#2563eb', color: '#fff', textDecoration: 'none', borderRadius: 8, padding: '10px 24px', fontSize: 15, fontWeight: 500 },
  embed:       { border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden', marginTop: 16 },
  image:       { maxWidth: '100%', borderRadius: 8, marginTop: 16, display: 'block' },
  audio:       { width: '100%', marginTop: 24 },
  video:       { width: '100%', borderRadius: 8, marginTop: 16 },
  pdfFrame:    { width: '100%', height: 600, border: '1px solid #e2e8f0', borderRadius: 8, marginTop: 16 },
  downloadBtn: { display: 'inline-block', marginTop: 16, background: '#0f172a', color: '#fff', textDecoration: 'none', borderRadius: 8, padding: '10px 24px', fontSize: 14, fontWeight: 500 },
  caption:     { fontSize: 14, color: '#64748b', marginTop: 24 },
  footer:      { fontSize: 12, color: '#94a3b8', marginTop: 32 },
};
