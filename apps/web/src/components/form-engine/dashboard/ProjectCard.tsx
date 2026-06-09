'use client';

// Form Engine — Dashboard / Block A: the singleton project card.
//
// Faithful port of the prototype's project card (tmp/form_engine/src/app.jsx):
// the gradient "G" BrandLogo, the project name with a mono code Pill and a
// "Singleton" good-dot Pill, the singleton subtitle, then a right-aligned row of
// Stats (Languages / Components / Active forms) separated by vertical rules.
//
// Every value comes from the hooks — languages are NEVER hardcoded. If the
// project has a single language (e.g. `["en"]`) only `EN` is shown.

import { useTranslations } from 'next-intl';
import type { FormEngineProject } from '@ga10/shared';
import { Flag } from '@/components/Flag';
import { BrandLogo } from '../ui/BrandLogo';
import { Pill } from '../ui/Pill';
import { Stat } from '../ui/Stat';

export interface ProjectCardProps {
  project: FormEngineProject;
  /** Number of components on the project (Stats: Components). */
  componentsCount: number;
  /** Forms in ready/approved status across the project (Stats: Active forms). */
  activeFormsCount: number;
}

export function ProjectCard({
  project,
  componentsCount,
  activeFormsCount,
}: ProjectCardProps) {
  const t = useTranslations('formEngine.dashboard');

  // Languages → real flag SVGs (via the `flag-icons` CSS classes), rendered
  // through the shared <Flag /> atom so the visuals are identical to the
  // LanguageSelector dropdown and the project form-engine editor.
  const languages = project.languages;

  return (
    <section className="fe-card fe-dash-project">
      <BrandLogo size={52} />
      <div className="fe-dash-project-body">
        <div className="fe-dash-project-head">
          <h2 className="fe-dash-project-title">{project.name}</h2>
          <Pill tone="neutral" mono>
            {project.code}
          </Pill>
          <Pill tone="good" dot>
            {t('singleton')}
          </Pill>
        </div>
        <p className="fe-dash-project-desc">{t('projectDescription')}</p>
      </div>
      <div className="fe-dash-stats">
        <Stat
          label={t('languages')}
          value={
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {languages.map((code) => (
                <Flag key={code} code={code} height={16} />
              ))}
            </span>
          }
        />
        <Stat label={t('componentsCount')} value={componentsCount} withRule />
        <Stat label={t('activeForms')} value={activeFormsCount} withRule />
      </div>
    </section>
  );
}
