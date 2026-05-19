// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { IngestPipeline } from '../workbench/IngestPipeline';
import { makeWorkbenchForm, renderWithProviders } from './test-utils';

describe('IngestPipeline', () => {
  it('shows all four lifecycle stages', () => {
    renderWithProviders(
      <IngestPipeline form={makeWorkbenchForm({ status: 'ready' })} />,
    );
    for (const stage of ['uploaded', 'analyzing', 'ready', 'approved']) {
      expect(
        screen.getByTestId(`fe-pipeline-stage-${stage}`),
      ).toBeInTheDocument();
    }
  });

  it('marks earlier stages done and the current stage active', () => {
    renderWithProviders(
      <IngestPipeline form={makeWorkbenchForm({ status: 'ready' })} />,
    );
    expect(screen.getByTestId('fe-pipeline-stage-uploaded')).toHaveAttribute(
      'data-state',
      'done',
    );
    expect(screen.getByTestId('fe-pipeline-stage-ready')).toHaveAttribute(
      'data-state',
      'active',
    );
    expect(screen.getByTestId('fe-pipeline-stage-approved')).toHaveAttribute(
      'data-state',
      'pending',
    );
  });

  it('renders the AI summary once analysis completed', () => {
    renderWithProviders(
      <IngestPipeline
        form={makeWorkbenchForm({
          status: 'ready',
          detectedType: 'Intake form',
          confidence: 0.8,
        })}
      />,
    );
    expect(screen.getByText('Intake form')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('surfaces an analyze error', () => {
    renderWithProviders(
      <IngestPipeline
        form={makeWorkbenchForm({
          status: 'uploaded',
          analyzeError: 'document unreadable',
        })}
      />,
    );
    expect(screen.getByTestId('fe-pipeline-error')).toHaveTextContent(
      'document unreadable',
    );
  });
});
