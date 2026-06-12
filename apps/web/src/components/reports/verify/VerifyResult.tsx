import { getTranslations } from 'next-intl/server';

interface VerifyData {
  templateName: string;
  generatedAt: string;
  hash: string;
  signedAt: string | null;
  /** §8.5: when false (verifyMode='confirm') the document is not exposed, only confirmed. */
  previewAllowed: boolean;
}

interface Props {
  data: VerifyData | null;
  rateLimited?: boolean;
}

export async function VerifyResult({ data, rateLimited }: Props) {
  const t = await getTranslations('reports.verify');

  if (rateLimited) {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <i className="pi pi-exclamation-triangle text-4xl text-[var(--color-warning)]" />
        <p className="text-lg font-semibold">{t('rateLimited')}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <i className="pi pi-times-circle text-4xl text-[var(--color-danger)]" />
        <p className="text-2xl font-bold text-[var(--color-danger)]">{t('invalid')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 py-12 max-w-lg mx-auto">
      <div className="w-20 h-20 rounded-full bg-green-100 dark:bg-green-900/40 flex items-center justify-center">
        <i className="pi pi-shield text-4xl text-[var(--color-success)]" />
      </div>
      <p className="text-2xl font-bold text-[var(--color-success)]">{t('valid')}</p>
      <div className="w-full border border-[var(--color-border)] rounded-[var(--radius)] divide-y divide-[var(--color-border)]">
        <Row label={t('template')} value={data.templateName} />
        <Row label={t('generatedAt')} value={new Date(data.generatedAt).toLocaleString()} />
        {data.signedAt && <Row label={t('signedBy')} value={new Date(data.signedAt).toLocaleString()} />}
        <Row label={t('hash')} value={data.hash} mono />
      </div>
      {/* §8.5: only show the document link when the template's verifyMode is 'preview'. */}
      {data.previewAllowed && (
        <a
          href={`/api/reports/download/public/${data.hash}`}
          className="text-sm text-[var(--color-primary)] hover:underline flex items-center gap-1"
        >
          <i className="pi pi-file-pdf" /> {t('viewDocument')}
        </a>
      )}
      <p className="text-xs text-[var(--color-muted)] flex items-center gap-1">
        <i className="pi pi-lock" /> {t('poweredBy')}
      </p>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1 px-4 py-3">
      <span className="text-xs text-[var(--color-muted)] sm:w-36 shrink-0">{label}</span>
      <span className={`text-sm break-all ${mono ? 'font-mono text-xs' : ''}`}>{value}</span>
    </div>
  );
}
