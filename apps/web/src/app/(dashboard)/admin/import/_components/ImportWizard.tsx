'use client';

import type { ReactNode } from 'react';
import { Steps } from 'primereact/steps';
import { useTranslations } from 'next-intl';
import type { WizardStep } from '@ga10/shared/schemas/import-registry';

export interface ImportWizardProps {
  step: WizardStep;
  onStepChange?: (step: WizardStep) => void;
  children: ReactNode;
}

const STEPS: WizardStep[] = ['select', 'upload', 'mapping', 'preview', 'done'];

const STEP_LABELS: Record<WizardStep, string> = {
  select: 'select',
  upload: 'upload',
  mapping: 'mapping',
  preview: 'preview',
  done: 'done',
};

export function ImportWizard({ step, onStepChange, children }: ImportWizardProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const activeIndex = STEPS.indexOf(step);

  const model = STEPS.map((s) => ({ label: t(`steps.${STEP_LABELS[s]}`) }));

  return (
    <div className="flex flex-col gap-6">
      <Steps
        model={model}
        activeIndex={activeIndex}
        onSelect={(e) => {
          const idx = e.index as number;
          if (onStepChange && idx <= activeIndex) onStepChange(STEPS[idx]!);
        }}
        readOnly={!onStepChange}
      />
      <div>{children}</div>
    </div>
  );
}
