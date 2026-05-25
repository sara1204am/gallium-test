'use client';

// Form Engine — Dashboard / Block A (spec §4): the singleton project card.
//
// Title + mono code chip, the singleton description line, and a 3-column
// definition list (Languages / Default language / Components). Every value comes
// from `useProjectOverview()` — languages are NEVER hardcoded.

import { useTranslations } from 'next-intl';
import type { FormEngineProject } from '@ga10/shared';

export interface ProjectCardProps {
  project: FormEngineProject;
  componentsCount: number;
}

export function ProjectCard({ project, componentsCount }: ProjectCardProps) {
  const t = useTranslations('formEngine.dashboard');

  return (
    <section className="fe-card fe-dash-project">
      <div className="fe-dash-project-head">
        <h2 className="fe-dash-project-title">{project.name}</h2>
        <span className="fe-code-chip">{project.code}</span>
      </div>
      <p className="fe-dash-project-desc">{t('projectDescription')}</p>

      <dl className="fe-dl">
        <div>
          <dt className="fe-dl-term">{t('languages')}</dt>
          <dd className="fe-dl-def fe-dl-langs">
            {project.languages.map((lang) => (
              <span key={lang} className="fe-code-chip">
                {lang}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt className="fe-dl-term">{t('defaultLanguage')}</dt>
          <dd className="fe-dl-def">{project.defaultLanguage}</dd>
        </div>
        <div>
          <dt className="fe-dl-term">{t('componentsCount')}</dt>
          <dd className="fe-dl-def">{componentsCount}</dd>
        </div>
      </dl>
    </section>
  );
}
