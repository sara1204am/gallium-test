'use client';

import { useTranslations } from 'next-intl';
import { ReportButton } from '@/components/reports/viewer/ReportButton';

// Reports (D6/R4): now backed by the report engine merged in from
// `feat/reports-development`. Renders the beneficiary report actions
// (fact sheet + certificate) that previously lived in the page header.
export function ReportsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.reports');
  const tReports = useTranslations('reports.examples');
  return (
    <div>
      <div className="mb-4">
        <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
        <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <ReportButton
          reportSlug="ficha-beneficiario"
          params={{ id: beneficiaryId }}
          label={tReports('factSheet.action')}
          output="pdf"
        />
        <ReportButton
          reportSlug="constancia-beneficiario"
          params={{ id: beneficiaryId }}
          label={tReports('certificate.action')}
          output="pdf"
        />
      </div>
    </div>
  );
}
