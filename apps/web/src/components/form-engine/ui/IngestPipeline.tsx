'use client';

// Form Engine — IngestPipeline (spec §5 / §11).
//
// Horizontal 5-step tracker for the document ingest lifecycle:
//   uploaded → analyzing → analyzed → ready → approved
// Steps before the current one render a check mark (complete); the current step
// renders its 1-based number in the accent color; later steps stay neutral.
// Connectors between markers fill green once both ends are complete.
//
// Presentational: takes a `status` (the form's current lifecycle stage) and
// derives complete/current/pending per step. Step labels come from
// `formEngine.status.*`; the region is labelled `formEngine.pipeline.ariaLabel`.

import { useTranslations } from 'next-intl';
import type { WorkbenchFormStatus } from '@ga10/shared';

/** Ordered ingest stages — the tracker always shows all five. */
const STEPS: WorkbenchFormStatus[] = [
  'uploaded',
  'analyzing',
  'analyzed',
  'ready',
  'approved',
];

export interface IngestPipelineProps {
  /** Current lifecycle stage; everything before it is complete. */
  status: WorkbenchFormStatus;
  className?: string;
}

export function IngestPipeline({ status, className }: IngestPipelineProps) {
  const t = useTranslations('formEngine.status');
  const tPipe = useTranslations('formEngine.pipeline');
  const currentIndex = STEPS.indexOf(status);

  return (
    <ol
      className={['fe-pipeline', className].filter(Boolean).join(' ')}
      aria-label={tPipe('ariaLabel')}
    >
      {STEPS.map((step, i) => {
        const isComplete = currentIndex > i;
        const isCurrent = currentIndex === i;
        const state = isComplete
          ? 'is-complete'
          : isCurrent
            ? 'is-current'
            : 'is-pending';
        return (
          <li
            key={step}
            className={`fe-pipeline-step ${state}`}
            aria-current={isCurrent ? 'step' : undefined}
          >
            <span className="fe-pipeline-marker">
              {isComplete ? (
                <i className="pi pi-check" aria-hidden />
              ) : (
                i + 1
              )}
            </span>
            <span className="fe-pipeline-label">{t(step)}</span>
          </li>
        );
      })}
    </ol>
  );
}
