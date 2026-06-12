'use client';

// Form Engine — DocsModal article content.
//
// Produces the per-topic TOC entries + JSX for each section, plus the article
// intro paragraph and final callout. This is the static documentation data for
// all six articles (gettingStarted, fieldTypes, expressions, catalogs, aiTools,
// publishing); all visible text flows through the passed-in `t` translator.

import { Callout } from './Callout';
import { Chips } from './Chips';
import { CodeBlock } from './CodeBlock';
import { FeatureGrid } from './FeatureGrid';
import { TypeCard } from './TypeCard';
import { slugify } from './helpers';
import type { ArticleTranslate, DocsTopic, SectionSpec } from './types';

export function ArticleHeader({
  topic,
  t,
}: {
  topic: DocsTopic;
  t: ArticleTranslate;
}) {
  return <p className="fe-docs-intro">{t(`${topic}.intro`)}</p>;
}

export function ArticleFooter({
  topic,
  t,
}: {
  topic: DocsTopic;
  t: ArticleTranslate;
}) {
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

export function getSections(
  topic: DocsTopic,
  t: ArticleTranslate,
): SectionSpec[] {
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
