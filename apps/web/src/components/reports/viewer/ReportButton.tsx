'use client';
import { useEffect } from 'react';
import { Button } from 'primereact/button';
import { useReport } from '@/hooks/use-report';
import type { ReportEngine, ReportOutput } from '@ga10/shared';

interface ReportButtonProps {
  templateId?: string;
  reportSlug?: string;
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
  label: string;
  onGenerated?: (downloadUrl: string) => void;
  onError?: (message: string) => void;
}

export function ReportButton({
  templateId,
  reportSlug,
  params,
  output = 'pdf',
  engine = 'auto',
  label,
  onGenerated,
  onError,
}: ReportButtonProps) {
  const { generate, status, progress, downloadUrl, error } = useReport({
    templateId,
    reportSlug,
    params,
    output,
    engine,
  });

  useEffect(() => {
    if (status === 'done' && downloadUrl) {
      if (onGenerated) {
        onGenerated(downloadUrl);
      } else {
        window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      }
    }
  }, [status, downloadUrl, onGenerated]);

  useEffect(() => {
    if (status === 'error' && error) {
      onError?.(error);
    }
  }, [status, error, onError]);

  const isLoading = status === 'generating';
  const progressLabel = progress !== null ? ` ${progress}%` : '';

  return (
    <Button
      label={isLoading ? `${label}${progressLabel}` : label}
      icon={isLoading ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'}
      loading={isLoading}
      disabled={isLoading}
      onClick={() => void generate()}
    />
  );
}
