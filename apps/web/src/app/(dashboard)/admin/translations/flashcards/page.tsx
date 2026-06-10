import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { prisma } from '@/server/prisma';
import { TabsBar } from '../_components/TabsBar';
import { Icon } from '../_components/ui';
import { EmptyState } from '../_components/empty-states/EmptyState';

export const metadata = { title: 'Flashcards — Translation Manager' };
export const dynamic = 'force-dynamic';

/**
 * Flashcards landing (no language) — lists the active, non-base languages and
 * lets the author jump into Fill or Review flashcards for one. If exactly one
 * translatable language exists we still show the picker so the mode choice
 * stays explicit. The per-language card links to `/flashcards/[code]?mode=…`.
 */
export default async function FlashcardsPage() {
  const t = await getTranslations('translationManager.flashcardsPicker');
  const languages = await prisma.translation_language.findMany({
    where: { isActive: true, isBase: false },
    orderBy: { code: 'asc' },
    select: { code: true, name: true, flag: true },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '24px 32px', overflowY: 'auto' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <header style={{ marginBottom: 18 }}>
            <h1
              style={{
                fontFamily: 'var(--tm-font)',
                fontSize: 22,
                fontWeight: 700,
                color: 'var(--tm-text)',
                margin: '0 0 4px',
              }}
            >
              {t('title')}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--tm-text-3)', margin: 0 }}>{t('subtitle')}</p>
          </header>

          {languages.length === 0 ? (
            <EmptyState icon="zap" title={t('title')} message={t('empty')} />
          ) : (
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
              aria-label={t('chooseLanguage')}
            >
              {languages.map((l) => (
                <li
                  key={l.code}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '14px 16px',
                    background: 'var(--tm-surface)',
                    border: '1px solid var(--tm-border)',
                    borderRadius: 11,
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 34,
                      height: 26,
                      borderRadius: 5,
                      background: 'var(--tm-surface-2)',
                      border: '1px solid var(--tm-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--tm-text-2)',
                      flexShrink: 0,
                    }}
                  >
                    {l.flag ?? l.code.slice(0, 2).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>
                      {l.name}
                    </span>
                    <span
                      style={{
                        display: 'block',
                        fontFamily: 'var(--tm-mono)',
                        fontSize: 12,
                        color: 'var(--tm-text-3)',
                      }}
                    >
                      {l.code}
                    </span>
                  </span>
                  <Link
                    href={`/admin/translations/flashcards/${l.code}?mode=fill`}
                    style={pillStyle('var(--tm-accent)')}
                  >
                    <Icon name="zap" size={14} color="currentColor" />
                    {t('fill')}
                  </Link>
                  <Link
                    href={`/admin/translations/flashcards/${l.code}?mode=review`}
                    style={pillStyle('var(--tm-text-2)')}
                  >
                    <Icon name="eye" size={14} color="currentColor" />
                    {t('review')}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function pillStyle(color: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '7px 12px',
    borderRadius: 8,
    border: '1px solid var(--tm-border)',
    background: 'var(--tm-surface)',
    color,
    fontSize: 13,
    fontWeight: 600,
    textDecoration: 'none',
    whiteSpace: 'nowrap',
  };
}
