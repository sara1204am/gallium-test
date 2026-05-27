'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import {
  BUG_REPORT_ALLOWED_TRANSITIONS,
  type BugReportStatus,
} from '@ga10/shared';

interface BugReportStatusChangerProps {
  current: BugReportStatus;
  onChange: (next: BugReportStatus) => Promise<void> | void;
  disabled?: boolean;
}

const STATUSES: BugReportStatus[] = ['open', 'in_progress', 'resolved', 'closed', 'escalated'];

export function BugReportStatusChanger({ current, onChange, disabled }: BugReportStatusChangerProps) {
  const t = useTranslations('adminBugReports.status');
  const tToast = useTranslations('adminBugReports.toast');
  const [pending, setPending] = useState(false);

  const allowed = useMemo(() => new Set<BugReportStatus>(BUG_REPORT_ALLOWED_TRANSITIONS[current] ?? []), [current]);
  const options = STATUSES.map((s) => ({
    label: t(s),
    value: s,
    disabled: s !== current && !allowed.has(s),
  }));

  return (
    <div className="flex items-center gap-2">
      <ConfirmDialog />
      <span className="text-sm font-medium">{tToast('statusUpdated', { status: '' }).replace('a ', '')}</span>
      <Dropdown
        value={current}
        options={options}
        disabled={disabled || pending}
        onChange={(e) => {
          const next = e.value as BugReportStatus;
          if (next === current) return;
          confirmDialog({
            message: tToast('statusUpdated', { status: t(next) }),
            header: t(next),
            accept: async () => {
              setPending(true);
              try {
                await onChange(next);
              } finally {
                setPending(false);
              }
            },
          });
        }}
        optionDisabled="disabled"
      />
    </div>
  );
}
