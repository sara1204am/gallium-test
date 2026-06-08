'use client';

// Form Engine — DocsModal (redesigned).
//
// Single PrimeReact Dialog launched from `DocsDropdown`. Receives a `topic`
// key matching one of the 6 documentation articles (gettingStarted, fieldTypes,
// expressions, catalogs, aiTools, publishing) and renders the corresponding
// structured article using a hero gradient header, a left-rail table of
// contents (collapsing to a chip strip on mobile), section cards in the
// right pane, operator/code chips and copyable code blocks.
//
// The Dialog is portaled to <body> by PrimeReact, so the modal body is wrapped
// in a `.fe-scope` div so the `--fe-*` tokens cascade. On desktop the modal is
// ~960px wide; on mobile (<=640px) it is full-screen.
//
// Public API is unchanged: <DocsModal open topic onClose />.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';

export type DocsTopic =
  | 'gettingStarted'
  | 'fieldTypes'
  | 'expressions'
  | 'catalogs'
  | 'aiTools'
  | 'publishing';

export interface DocsModalProps {
  /** Whether the modal is visible. */
  open: boolean;
  /** Which article to render. */
  topic: DocsTopic;
  /** Called when the user closes the modal (× / Escape / mask). */
  onClose: () => void;
}

const TOPIC_ICONS: Record<DocsTopic, string> = {
  gettingStarted: 'pi pi-book',
  fieldTypes: 'pi pi-th-large',
  expressions: 'pi pi-code',
  catalogs: 'pi pi-tags',
  aiTools: 'pi pi-sparkles',
  publishing: 'pi pi-cloud-upload',
};

export function DocsModal({ open, topic, onClose }: DocsModalProps) {
  const t = useTranslations('formEngine.docs.articles');
  const tCommon = useTranslations('formEngine.docs');
  const icon = TOPIC_ICONS[topic];
  const title = tCommon(topic);
  const subtitle = tCommon(`${topic}Sub`);

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      showHeader={false}
      modal
      draggable={false}
      resizable={false}
      dismissableMask
      closeOnEscape
      className="fe-docs-modal-dialog"
      contentClassName="fe-docs-modal-content"
      style={{ width: 'min(960px, 96vw)' }}
      contentStyle={{ padding: 0 }}
    >
      <div className="fe-scope fe-docs-modal-root">
        <DocsHeader
          icon={icon}
          title={title}
          subtitle={subtitle}
          onClose={onClose}
        />
        <DocsLayout topic={topic} t={t} tocLabel={tCommon('toc')} />
      </div>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Hero header
// -----------------------------------------------------------------------------

interface DocsHeaderProps {
  icon: string;
  title: string;
  subtitle: string;
  onClose: () => void;
}

function DocsHeader({ icon, title, subtitle, onClose }: DocsHeaderProps) {
  return (
    <header className="fe-docs-modal-hero">
      <div className="fe-docs-modal-hero-inner">
        <span className="fe-docs-modal-hero-icon" aria-hidden>
          <i className={icon} />
        </span>
        <div className="fe-docs-modal-hero-text">
          <h2 className="fe-docs-modal-hero-title">{title}</h2>
          <p className="fe-docs-modal-hero-subtitle">{subtitle}</p>
        </div>
      </div>
      <Button
        type="button"
        text
        rounded
        icon="pi pi-times"
        className="fe-docs-modal-hero-close"
        aria-label="Close"
        onClick={onClose}
      />
    </header>
  );
}

// -----------------------------------------------------------------------------
// Layout: left TOC + right scrollable content (or chip strip on mobile)
// -----------------------------------------------------------------------------

interface DocsLayoutProps {
  topic: DocsTopic;
  t: ArticleTranslate;
  tocLabel: string;
}

interface TocEntry {
  id: string;
  label: string;
  icon: string;
}

function DocsLayout({ topic, t, tocLabel }: DocsLayoutProps) {
  const sections = useMemo(() => getSections(topic, t), [topic, t]);
  const tocEntries: TocEntry[] = useMemo(
    () => sections.map((s) => ({ id: s.id, label: s.title, icon: s.icon })),
    [sections],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string>(
    tocEntries[0]?.id ?? '',
  );

  // Scrollspy via IntersectionObserver on the scrollable right pane.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>('[data-fe-docs-section]'),
    );
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the entry with the largest intersection ratio.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0];
        if (top) {
          const id = (top.target as HTMLElement).dataset.feDocsSection;
          if (id) setActiveId(id);
        }
      },
      {
        root,
        // A band near the top of the scroll area triggers "active".
        rootMargin: '-10% 0px -70% 0px',
        threshold: [0, 0.25, 0.5, 0.75, 1],
      },
    );
    targets.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [topic, tocEntries.length]);

  const handleTocClick = useCallback((id: string) => {
    const root = scrollRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>(
      `[data-fe-docs-section="${id}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    }
  }, []);

  // Scroll-shadow signals (top/bottom).
  const [scrollState, setScrollState] = useState<{
    top: boolean;
    bottom: boolean;
  }>({ top: false, bottom: false });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const top = el.scrollTop > 4;
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
      setScrollState((prev) =>
        prev.top === top && prev.bottom === bottom
          ? prev
          : { top, bottom },
      );
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, [topic]);

  return (
    <div className="fe-docs-modal-layout">
      <aside
        className="fe-docs-modal-toc"
        aria-label={tocLabel}
      >
        <div className="fe-docs-modal-toc-label">{tocLabel}</div>
        <nav className="fe-docs-modal-toc-list">
          {tocEntries.map((entry) => {
            const isActive = entry.id === activeId;
            return (
              <Button
                key={entry.id}
                type="button"
                text
                aria-current={isActive ? 'true' : undefined}
                className={`fe-docs-modal-toc-item${isActive ? ' is-active' : ''}`}
                onClick={() => handleTocClick(entry.id)}
              >
                <span className="fe-docs-modal-toc-dot" aria-hidden>
                  <i className={entry.icon} />
                </span>
                <span className="fe-docs-modal-toc-label-text">
                  {entry.label}
                </span>
              </Button>
            );
          })}
        </nav>
      </aside>

      <div
        className={`fe-docs-modal-scroll${scrollState.top ? ' has-top-shadow' : ''}${scrollState.bottom ? ' has-bottom-shadow' : ''}`}
        ref={scrollRef}
      >
        <div className="fe-docs-modal-article">
          <ArticleHeader topic={topic} t={t} />
          {sections.map((section) => (
            <ArticleSection
              key={section.id}
              id={section.id}
              icon={section.icon}
              title={section.title}
              step={section.step}
            >
              {section.content}
            </ArticleSection>
          ))}
          <ArticleFooter topic={topic} t={t} />
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Article header (intro paragraph) + footer (final callout)
// -----------------------------------------------------------------------------

function ArticleHeader({ topic, t }: { topic: DocsTopic; t: ArticleTranslate }) {
  return <p className="fe-docs-intro">{t(`${topic}.intro`)}</p>;
}

function ArticleFooter({ topic, t }: { topic: DocsTopic; t: ArticleTranslate }) {
  const tCallout = (key: string) => t(`callout.${key}`);
  if (topic === 'aiTools') {
    return (
      <Callout tone="note" label={tCallout('noteLabel')}>
        {t('aiTools.tip')}
      </Callout>
    );
  }
  return (
    <Callout tone="tip" label={tCallout('tipLabel')}>
      {t(`${topic}.tip`)}
    </Callout>
  );
}

// -----------------------------------------------------------------------------
// Article section card (with optional step number badge)
// -----------------------------------------------------------------------------

interface ArticleSectionProps {
  id: string;
  icon: string;
  title: string;
  step?: number;
  children: ReactNode;
}

function ArticleSection({
  id,
  icon,
  title,
  step,
  children,
}: ArticleSectionProps) {
  return (
    <section
      className="fe-docs-section"
      data-fe-docs-section={id}
      id={`fe-docs-${id}`}
    >
      <header className="fe-docs-section-header">
        {step !== undefined && (
          <span className="fe-docs-section-step" aria-hidden>
            {step}
          </span>
        )}
        <span className="fe-docs-section-icon" aria-hidden>
          <i className={icon} />
        </span>
        <h3 className="fe-docs-section-title">{title}</h3>
      </header>
      <div className="fe-docs-section-body">{children}</div>
    </section>
  );
}

// -----------------------------------------------------------------------------
// Callout
// -----------------------------------------------------------------------------

interface CalloutProps {
  /** Visual tone: tip (accent), note (info), see-also (neutral). */
  tone?: 'tip' | 'note' | 'see-also';
  label: string;
  children: ReactNode;
}

function Callout({ tone = 'tip', label, children }: CalloutProps) {
  const icon =
    tone === 'tip'
      ? 'pi pi-bolt'
      : tone === 'note'
        ? 'pi pi-info-circle'
        : 'pi pi-external-link';
  return (
    <aside className={`fe-docs-callout is-${tone}`}>
      <span className="fe-docs-callout-icon" aria-hidden>
        <i className={icon} />
      </span>
      <div className="fe-docs-callout-body">
        <span className="fe-docs-callout-label">{label}</span>{' '}
        <span className="fe-docs-callout-text">{children}</span>
      </div>
    </aside>
  );
}

// -----------------------------------------------------------------------------
// Code block with Copy button
// -----------------------------------------------------------------------------

function CodeBlock({ snippet }: { snippet: string }) {
  const tCommon = useTranslations('formEngine.docs');
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(snippet).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      });
    }
  }, [snippet]);

  return (
    <div className="fe-docs-code-wrap">
      <pre className="fe-docs-code-block">
        <code>{snippet}</code>
      </pre>
      <Button
        type="button"
        text
        size="small"
        icon={copied ? 'pi pi-check' : 'pi pi-copy'}
        className="fe-docs-code-copy"
        aria-label={tCommon('copy')}
        onClick={handleCopy}
      >
        <span className="fe-docs-code-copy-label">
          {copied ? tCommon('copied') : tCommon('copy')}
        </span>
      </Button>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Chip rows / type cards / feature grid helpers
// -----------------------------------------------------------------------------

function Chips({ items }: { items: string[] }) {
  return (
    <div className="fe-docs-chip-row">
      {items.map((item) => (
        <code className="fe-docs-chip" key={item}>
          {item}
        </code>
      ))}
    </div>
  );
}

interface TypeCardProps {
  icon: string;
  title: string;
  items: Array<{ name: string; desc: string; icon: string }>;
}

function TypeCard({ icon, title, items }: TypeCardProps) {
  return (
    <div className="fe-docs-type-card">
      <header className="fe-docs-type-card-header">
        <span className="fe-docs-type-card-icon" aria-hidden>
          <i className={icon} />
        </span>
        <span className="fe-docs-type-card-title">{title}</span>
      </header>
      <ul className="fe-docs-type-list">
        {items.map((item) => (
          <li className="fe-docs-type-item" key={item.name}>
            <span className="fe-docs-type-item-icon" aria-hidden>
              <i className={item.icon} />
            </span>
            <span className="fe-docs-type-item-text">
              <span className="fe-docs-type-item-name">{item.name}</span>
              <span className="fe-docs-type-item-desc">{item.desc}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface FeatureItemProps {
  icon: string;
  name: string;
  desc: string;
}

function FeatureGrid({ items }: { items: FeatureItemProps[] }) {
  return (
    <div className="fe-docs-feature-grid">
      {items.map((item) => (
        <div className="fe-docs-feature-item" key={item.name}>
          <span className="fe-docs-feature-icon" aria-hidden>
            <i className={item.icon} />
          </span>
          <div className="fe-docs-feature-text">
            <span className="fe-docs-feature-name">{item.name}</span>
            <span className="fe-docs-feature-desc">{item.desc}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sections by topic — produces the TOC entries + JSX for each section.
// -----------------------------------------------------------------------------

type ArticleTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

interface SectionSpec {
  id: string;
  icon: string;
  title: string;
  step?: number;
  content: ReactNode;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function getSections(topic: DocsTopic, t: ArticleTranslate): SectionSpec[] {
  switch (topic) {
    case 'gettingStarted':
      return [
        {
          id: 'step-1',
          icon: 'pi pi-upload',
          title: t('gettingStarted.step1Title'),
          step: 1,
          content: (
            <>
              <p>{t('gettingStarted.step1Body')}</p>
              <ul className="fe-docs-list is-accent">
                <li>{t('gettingStarted.step1Bullet1')}</li>
                <li>{t('gettingStarted.step1Bullet2')}</li>
              </ul>
            </>
          ),
        },
        {
          id: 'step-2',
          icon: 'pi pi-sliders-h',
          title: t('gettingStarted.step2Title'),
          step: 2,
          content: (
            <>
              <p>{t('gettingStarted.step2Body')}</p>
              <ul className="fe-docs-list is-accent">
                <li>{t('gettingStarted.step2Bullet1')}</li>
                <li>{t('gettingStarted.step2Bullet2')}</li>
                <li>{t('gettingStarted.step2Bullet3')}</li>
              </ul>
            </>
          ),
        },
        {
          id: 'step-3',
          icon: 'pi pi-save',
          title: t('gettingStarted.step3Title'),
          step: 3,
          content: <p>{t('gettingStarted.step3Body')}</p>,
        },
        {
          id: 'step-4',
          icon: 'pi pi-cloud-upload',
          title: t('gettingStarted.step4Title'),
          step: 4,
          content: (
            <>
              <p>{t('gettingStarted.step4Body')}</p>
              <ul className="fe-docs-list is-accent">
                <li>{t('gettingStarted.step4Bullet1')}</li>
                <li>{t('gettingStarted.step4Bullet2')}</li>
              </ul>
            </>
          ),
        },
      ];

    case 'fieldTypes': {
      const basic = {
        icon: 'pi pi-pencil',
        title: t('fieldTypes.basicTitle'),
        items: [
          {
            icon: 'pi pi-align-left',
            name: t('fieldTypes.basicShortText'),
            desc: t('fieldTypes.basicShortTextDesc'),
          },
          {
            icon: 'pi pi-align-justify',
            name: t('fieldTypes.basicLongText'),
            desc: t('fieldTypes.basicLongTextDesc'),
          },
          {
            icon: 'pi pi-hashtag',
            name: t('fieldTypes.basicNumber'),
            desc: t('fieldTypes.basicNumberDesc'),
          },
          {
            icon: 'pi pi-calendar',
            name: t('fieldTypes.basicDate'),
            desc: t('fieldTypes.basicDateDesc'),
          },
        ],
      };
      const choice = {
        icon: 'pi pi-list',
        title: t('fieldTypes.choiceTitle'),
        items: [
          {
            icon: 'pi pi-chevron-down',
            name: t('fieldTypes.choiceSelect'),
            desc: t('fieldTypes.choiceSelectDesc'),
          },
          {
            icon: 'pi pi-th-large',
            name: t('fieldTypes.choiceMulti'),
            desc: t('fieldTypes.choiceMultiDesc'),
          },
          {
            icon: 'pi pi-circle',
            name: t('fieldTypes.choiceRadio'),
            desc: t('fieldTypes.choiceRadioDesc'),
          },
          {
            icon: 'pi pi-check-square',
            name: t('fieldTypes.choiceCheckbox'),
            desc: t('fieldTypes.choiceCheckboxDesc'),
          },
          {
            icon: 'pi pi-star',
            name: t('fieldTypes.choiceRating'),
            desc: t('fieldTypes.choiceRatingDesc'),
          },
        ],
      };
      const media = {
        icon: 'pi pi-image',
        title: t('fieldTypes.mediaTitle'),
        items: [
          {
            icon: 'pi pi-camera',
            name: t('fieldTypes.mediaPhoto'),
            desc: t('fieldTypes.mediaPhotoDesc'),
          },
          {
            icon: 'pi pi-file-edit',
            name: t('fieldTypes.mediaRichText'),
            desc: t('fieldTypes.mediaRichTextDesc'),
          },
          {
            icon: 'pi pi-info-circle',
            name: t('fieldTypes.mediaNote'),
            desc: t('fieldTypes.mediaNoteDesc'),
          },
          {
            icon: 'pi pi-minus',
            name: t('fieldTypes.mediaSection'),
            desc: t('fieldTypes.mediaSectionDesc'),
          },
        ],
      };
      const advanced = {
        icon: 'pi pi-cog',
        title: t('fieldTypes.advancedTitle'),
        items: [
          {
            icon: 'pi pi-bolt',
            name: t('fieldTypes.advancedCalc'),
            desc: t('fieldTypes.advancedCalcDesc'),
          },
          {
            icon: 'pi pi-eye-slash',
            name: t('fieldTypes.advancedHidden'),
            desc: t('fieldTypes.advancedHiddenDesc'),
          },
        ],
      };
      return [
        {
          id: slugify(basic.title),
          icon: basic.icon,
          title: basic.title,
          content: <TypeCard {...basic} />,
        },
        {
          id: slugify(choice.title),
          icon: choice.icon,
          title: choice.title,
          content: <TypeCard {...choice} />,
        },
        {
          id: slugify(media.title),
          icon: media.icon,
          title: media.title,
          content: <TypeCard {...media} />,
        },
        {
          id: slugify(advanced.title),
          icon: advanced.icon,
          title: advanced.title,
          content: <TypeCard {...advanced} />,
        },
      ];
    }

    case 'expressions':
      return [
        {
          id: slugify(t('expressions.refsTitle')),
          icon: 'pi pi-link',
          title: t('expressions.refsTitle'),
          content: (
            <>
              <p>{t('expressions.refsBody')}</p>
              <CodeBlock snippet={'${field_key}'} />
            </>
          ),
        },
        {
          id: slugify(t('expressions.operatorsTitle')),
          icon: 'pi pi-bolt',
          title: t('expressions.operatorsTitle'),
          content: (
            <>
              <p>{t('expressions.operatorsBody')}</p>
              <Chips
                items={[
                  '=',
                  '!=',
                  '<',
                  '<=',
                  '>',
                  '>=',
                  'and',
                  'or',
                  'not()',
                  'selected()',
                  'count-selected()',
                  'regex()',
                ]}
              />
            </>
          ),
        },
        {
          id: slugify(t('expressions.examplesTitle')),
          icon: 'pi pi-code',
          title: t('expressions.examplesTitle'),
          content: (
            <div className="fe-docs-examples">
              <CodeBlock snippet={'${age} >= 18'} />
              <CodeBlock snippet={"${country} = 'US'"} />
              <CodeBlock snippet={"selected(${docs}, 'passport')"} />
              <CodeBlock snippet={'not(${same_address})'} />
            </div>
          ),
        },
        {
          id: slugify(t('expressions.whereTitle')),
          icon: 'pi pi-sitemap',
          title: t('expressions.whereTitle'),
          content: (
            <ul className="fe-docs-list">
              <li>{t('expressions.whereConstraint')}</li>
              <li>{t('expressions.whereLogic')}</li>
              <li>{t('expressions.whereCalc')}</li>
            </ul>
          ),
        },
      ];

    case 'catalogs':
      return [
        {
          id: slugify(t('catalogs.bindTitle')),
          icon: 'pi pi-link',
          title: t('catalogs.bindTitle'),
          content: (
            <>
              <p>{t('catalogs.bindBody')}</p>
              <div className="fe-docs-chip-row">
                <code className="fe-docs-chip">{'${field_key}'}</code>
                <code className="fe-docs-chip">catalogCode</code>
              </div>
            </>
          ),
        },
        {
          id: slugify(t('catalogs.flowsTitle')),
          icon: 'pi pi-th-large',
          title: t('catalogs.flowsTitle'),
          content: (
            <ul className="fe-docs-list is-accent">
              <li>
                <strong>{t('catalogs.flowLibrary')}</strong>
                {' — '}
                {t('catalogs.flowLibraryDesc')}
              </li>
              <li>
                <strong>{t('catalogs.flowCreate')}</strong>
                {' — '}
                {t('catalogs.flowCreateDesc')}
              </li>
            </ul>
          ),
        },
        {
          id: slugify(t('catalogs.translateTitle')),
          icon: 'pi pi-globe',
          title: t('catalogs.translateTitle'),
          content: <p>{t('catalogs.translateBody')}</p>,
        },
      ];

    case 'aiTools':
      return [
        {
          id: slugify(t('aiTools.generateTitle')),
          icon: 'pi pi-sparkles',
          title: t('aiTools.generateTitle'),
          content: (
            <FeatureGrid
              items={[
                {
                  icon: 'pi pi-comments',
                  name: t('aiTools.generateFromPrompt'),
                  desc: t('aiTools.generateFromPromptDesc'),
                },
                {
                  icon: 'pi pi-list',
                  name: t('aiTools.suggestFields'),
                  desc: t('aiTools.suggestFieldsDesc'),
                },
                {
                  icon: 'pi pi-pencil',
                  name: t('aiTools.improveField'),
                  desc: t('aiTools.improveFieldDesc'),
                },
              ]}
            />
          ),
        },
        {
          id: slugify(t('aiTools.expressionsTitle')),
          icon: 'pi pi-code',
          title: t('aiTools.expressionsTitle'),
          content: (
            <FeatureGrid
              items={[
                {
                  icon: 'pi pi-bolt',
                  name: t('aiTools.suggestExpression'),
                  desc: t('aiTools.suggestExpressionDesc'),
                },
                {
                  icon: 'pi pi-envelope',
                  name: t('aiTools.generateMessage'),
                  desc: t('aiTools.generateMessageDesc'),
                },
              ]}
            />
          ),
        },
        {
          id: slugify(t('aiTools.localizeTitle')),
          icon: 'pi pi-language',
          title: t('aiTools.localizeTitle'),
          content: (
            <FeatureGrid
              items={[
                {
                  icon: 'pi pi-globe',
                  name: t('aiTools.translateAll'),
                  desc: t('aiTools.translateAllDesc'),
                },
              ]}
            />
          ),
        },
        {
          id: slugify(t('aiTools.documentTitle')),
          icon: 'pi pi-file',
          title: t('aiTools.documentTitle'),
          content: <p>{t('aiTools.documentBody')}</p>,
        },
      ];

    case 'publishing':
      return [
        {
          id: slugify(t('publishing.publishTitle')),
          icon: 'pi pi-cloud-upload',
          title: t('publishing.publishTitle'),
          content: <p>{t('publishing.publishBody')}</p>,
        },
        {
          id: slugify(t('publishing.deliverTitle')),
          icon: 'pi pi-link',
          title: t('publishing.deliverTitle'),
          content: (
            <>
              <ul className="fe-docs-list">
                <li>{t('publishing.deliverPublic')}</li>
                <li>{t('publishing.deliverBeneficiary')}</li>
              </ul>
              <div className="fe-docs-chip-row">
                <code className="fe-docs-chip">/f/[token]</code>
              </div>
            </>
          ),
        },
        {
          id: slugify(t('publishing.versionsTitle')),
          icon: 'pi pi-history',
          title: t('publishing.versionsTitle'),
          content: <p>{t('publishing.versionsBody')}</p>,
        },
      ];
  }
}
