'use client';

// Form Engine — DocsModal.
//
// Single PrimeReact Dialog launched from `DocsDropdown`. Receives a `topic`
// key matching one of the 6 documentation articles (gettingStarted, fieldTypes,
// expressions, catalogs, aiTools, publishing) and renders the corresponding
// structured article: intro paragraph + 2-4 sub-sections with an icon tile
// next to each H3, bullet/numbered lists, and a soft-bg callout at the bottom.
//
// The Dialog is portaled to <body> by PrimeReact, so the body is wrapped in a
// `.fe-scope` div so the `--fe-*` tokens cascade. Width ~720px (full-width on
// mobile). Closes on Escape and on the header × button.

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';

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

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={
        <div className="fe-scope">
          <div className="fe-docs-modal-header">
            <span className="fe-docs-modal-header-icon">
              <i className={icon} aria-hidden />
            </span>
            <div className="fe-docs-modal-header-text">
              <div className="fe-docs-modal-title">{title}</div>
              <div className="fe-docs-modal-subtitle">
                {tCommon(`${topic}Sub`)}
              </div>
            </div>
          </div>
        </div>
      }
      modal
      draggable={false}
      resizable={false}
      dismissableMask
      closeOnEscape
      className="fe-docs-modal-dialog"
      style={{ width: 'min(720px, 96vw)' }}
      contentStyle={{ padding: 0 }}
    >
      <div className="fe-scope fe-docs-modal-root">
        <Article topic={topic} t={t} />
      </div>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Article renderer
// -----------------------------------------------------------------------------

type ArticleTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

interface ArticleProps {
  t: ArticleTranslate;
}

interface DispatcherProps extends ArticleProps {
  topic: DocsTopic;
}

function Article({ topic, t }: DispatcherProps) {
  switch (topic) {
    case 'gettingStarted':
      return <GettingStartedArticle t={t} />;
    case 'fieldTypes':
      return <FieldTypesArticle t={t} />;
    case 'expressions':
      return <ExpressionsArticle t={t} />;
    case 'catalogs':
      return <CatalogsArticle t={t} />;
    case 'aiTools':
      return <AiToolsArticle t={t} />;
    case 'publishing':
      return <PublishingArticle t={t} />;
  }
}

// -----------------------------------------------------------------------------
// Shared section primitives
// -----------------------------------------------------------------------------

interface SectionProps {
  icon: string;
  title: string;
  children: ReactNode;
}

function Section({ icon, title, children }: SectionProps) {
  return (
    <section className="fe-docs-section">
      <header className="fe-docs-section-header">
        <span className="fe-docs-section-icon" aria-hidden>
          <i className={icon} />
        </span>
        <h3 className="fe-docs-section-title">{title}</h3>
      </header>
      <div className="fe-docs-section-body">{children}</div>
    </section>
  );
}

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
// Articles
// -----------------------------------------------------------------------------

function GettingStartedArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('gettingStarted.intro')}</p>

      <Section icon="pi pi-upload" title={t('gettingStarted.step1Title')}>
        <p>{t('gettingStarted.step1Body')}</p>
        <ul className="fe-docs-list">
          <li>{t('gettingStarted.step1Bullet1')}</li>
          <li>{t('gettingStarted.step1Bullet2')}</li>
        </ul>
      </Section>

      <Section icon="pi pi-sliders-h" title={t('gettingStarted.step2Title')}>
        <p>{t('gettingStarted.step2Body')}</p>
        <ul className="fe-docs-list">
          <li>{t('gettingStarted.step2Bullet1')}</li>
          <li>{t('gettingStarted.step2Bullet2')}</li>
          <li>{t('gettingStarted.step2Bullet3')}</li>
        </ul>
      </Section>

      <Section icon="pi pi-save" title={t('gettingStarted.step3Title')}>
        <p>{t('gettingStarted.step3Body')}</p>
      </Section>

      <Section
        icon="pi pi-cloud-upload"
        title={t('gettingStarted.step4Title')}
      >
        <p>{t('gettingStarted.step4Body')}</p>
        <ul className="fe-docs-list">
          <li>{t('gettingStarted.step4Bullet1')}</li>
          <li>{t('gettingStarted.step4Bullet2')}</li>
        </ul>
      </Section>

      <Callout tone="tip" label={t('callout.tipLabel')}>
        {t('gettingStarted.tip')}
      </Callout>
    </>
  );
}

function FieldTypesArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('fieldTypes.intro')}</p>

      <Section icon="pi pi-pencil" title={t('fieldTypes.basicTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('fieldTypes.basicShortText')}</strong>
            {' — '}
            {t('fieldTypes.basicShortTextDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.basicLongText')}</strong>
            {' — '}
            {t('fieldTypes.basicLongTextDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.basicNumber')}</strong>
            {' — '}
            {t('fieldTypes.basicNumberDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.basicDate')}</strong>
            {' — '}
            {t('fieldTypes.basicDateDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-list" title={t('fieldTypes.choiceTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('fieldTypes.choiceSelect')}</strong>
            {' — '}
            {t('fieldTypes.choiceSelectDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.choiceMulti')}</strong>
            {' — '}
            {t('fieldTypes.choiceMultiDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.choiceRadio')}</strong>
            {' — '}
            {t('fieldTypes.choiceRadioDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.choiceCheckbox')}</strong>
            {' — '}
            {t('fieldTypes.choiceCheckboxDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.choiceRating')}</strong>
            {' — '}
            {t('fieldTypes.choiceRatingDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-image" title={t('fieldTypes.mediaTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('fieldTypes.mediaPhoto')}</strong>
            {' — '}
            {t('fieldTypes.mediaPhotoDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.mediaRichText')}</strong>
            {' — '}
            {t('fieldTypes.mediaRichTextDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.mediaNote')}</strong>
            {' — '}
            {t('fieldTypes.mediaNoteDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.mediaSection')}</strong>
            {' — '}
            {t('fieldTypes.mediaSectionDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-cog" title={t('fieldTypes.advancedTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('fieldTypes.advancedCalc')}</strong>
            {' — '}
            {t('fieldTypes.advancedCalcDesc')}
          </li>
          <li>
            <strong>{t('fieldTypes.advancedHidden')}</strong>
            {' — '}
            {t('fieldTypes.advancedHiddenDesc')}
          </li>
        </ul>
      </Section>

      <Callout tone="tip" label={t('callout.tipLabel')}>
        {t('fieldTypes.tip')}
      </Callout>
    </>
  );
}

function ExpressionsArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('expressions.intro')}</p>

      <Section icon="pi pi-link" title={t('expressions.refsTitle')}>
        <p>{t('expressions.refsBody')}</p>
        <pre className="fe-docs-code-block">
          <code>{'${field_key}'}</code>
        </pre>
      </Section>

      <Section icon="pi pi-bolt" title={t('expressions.operatorsTitle')}>
        <p>{t('expressions.operatorsBody')}</p>
        <p className="fe-docs-chip-row">
          <code className="fe-docs-chip">=</code>
          <code className="fe-docs-chip">!=</code>
          <code className="fe-docs-chip">&lt;</code>
          <code className="fe-docs-chip">&lt;=</code>
          <code className="fe-docs-chip">&gt;</code>
          <code className="fe-docs-chip">&gt;=</code>
          <code className="fe-docs-chip">and</code>
          <code className="fe-docs-chip">or</code>
          <code className="fe-docs-chip">not()</code>
          <code className="fe-docs-chip">selected()</code>
          <code className="fe-docs-chip">count-selected()</code>
          <code className="fe-docs-chip">regex()</code>
        </p>
      </Section>

      <Section icon="pi pi-code" title={t('expressions.examplesTitle')}>
        <ul className="fe-docs-list">
          <li>
            <code className="fe-docs-inline-code">{'${age} >= 18'}</code>
          </li>
          <li>
            <code className="fe-docs-inline-code">{"${country} = 'US'"}</code>
          </li>
          <li>
            <code className="fe-docs-inline-code">
              {"selected(${docs}, 'passport')"}
            </code>
          </li>
          <li>
            <code className="fe-docs-inline-code">
              {'not(${same_address})'}
            </code>
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-sitemap" title={t('expressions.whereTitle')}>
        <ul className="fe-docs-list">
          <li>{t('expressions.whereConstraint')}</li>
          <li>{t('expressions.whereLogic')}</li>
          <li>{t('expressions.whereCalc')}</li>
        </ul>
      </Section>

      <Callout tone="tip" label={t('callout.tipLabel')}>
        {t('expressions.tip')}
      </Callout>
    </>
  );
}

function CatalogsArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('catalogs.intro')}</p>

      <Section icon="pi pi-link" title={t('catalogs.bindTitle')}>
        <p>{t('catalogs.bindBody')}</p>
      </Section>

      <Section icon="pi pi-th-large" title={t('catalogs.flowsTitle')}>
        <ol className="fe-docs-list is-numbered">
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
        </ol>
      </Section>

      <Section icon="pi pi-globe" title={t('catalogs.translateTitle')}>
        <p>{t('catalogs.translateBody')}</p>
      </Section>

      <Callout tone="tip" label={t('callout.tipLabel')}>
        {t('catalogs.tip')}
      </Callout>
    </>
  );
}

function AiToolsArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('aiTools.intro')}</p>

      <Section icon="pi pi-sparkles" title={t('aiTools.generateTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('aiTools.generateFromPrompt')}</strong>
            {' — '}
            {t('aiTools.generateFromPromptDesc')}
          </li>
          <li>
            <strong>{t('aiTools.suggestFields')}</strong>
            {' — '}
            {t('aiTools.suggestFieldsDesc')}
          </li>
          <li>
            <strong>{t('aiTools.improveField')}</strong>
            {' — '}
            {t('aiTools.improveFieldDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-code" title={t('aiTools.expressionsTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('aiTools.suggestExpression')}</strong>
            {' — '}
            {t('aiTools.suggestExpressionDesc')}
          </li>
          <li>
            <strong>{t('aiTools.generateMessage')}</strong>
            {' — '}
            {t('aiTools.generateMessageDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-language" title={t('aiTools.localizeTitle')}>
        <ul className="fe-docs-list">
          <li>
            <strong>{t('aiTools.translateAll')}</strong>
            {' — '}
            {t('aiTools.translateAllDesc')}
          </li>
        </ul>
      </Section>

      <Section icon="pi pi-file" title={t('aiTools.documentTitle')}>
        <p>{t('aiTools.documentBody')}</p>
      </Section>

      <Callout tone="note" label={t('callout.noteLabel')}>
        {t('aiTools.tip')}
      </Callout>
    </>
  );
}

function PublishingArticle({ t }: ArticleProps) {
  return (
    <>
      <p className="fe-docs-intro">{t('publishing.intro')}</p>

      <Section
        icon="pi pi-cloud-upload"
        title={t('publishing.publishTitle')}
      >
        <p>{t('publishing.publishBody')}</p>
      </Section>

      <Section icon="pi pi-link" title={t('publishing.deliverTitle')}>
        <ul className="fe-docs-list">
          <li>{t('publishing.deliverPublic')}</li>
          <li>{t('publishing.deliverBeneficiary')}</li>
        </ul>
      </Section>

      <Section icon="pi pi-history" title={t('publishing.versionsTitle')}>
        <p>{t('publishing.versionsBody')}</p>
      </Section>

      <Callout tone="tip" label={t('callout.tipLabel')}>
        {t('publishing.tip')}
      </Callout>
    </>
  );
}
