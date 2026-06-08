// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { IngestPipeline } from '../ui/IngestPipeline';
import { renderWithProviders } from './test-utils';

describe('IngestPipeline', () => {
  it('renders all five lifecycle step labels', () => {
    renderWithProviders(<IngestPipeline status="ready" />);
    for (const label of [
      'Uploaded',
      'Analyzing',
      'Analyzed',
      'Ready',
      'Approved',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('marks earlier steps complete, the current step current, later steps pending', () => {
    const { container } = renderWithProviders(<IngestPipeline status="ready" />);
    const steps = Array.from(
      container.querySelectorAll('.fe-pipeline-step'),
    );
    expect(steps).toHaveLength(5);
    // uploaded, analyzing, analyzed → complete; ready → current; approved → pending.
    expect(steps[0]).toHaveClass('is-complete');
    expect(steps[2]).toHaveClass('is-complete');
    expect(steps[3]).toHaveClass('is-current');
    expect(steps[4]).toHaveClass('is-pending');
  });

  it('shows check marks on complete steps and the number on the current step', () => {
    const { container } = renderWithProviders(
      <IngestPipeline status="analyzed" />,
    );
    const steps = Array.from(
      container.querySelectorAll('.fe-pipeline-step'),
    );
    // First two complete → check icons.
    expect(steps[0]?.querySelector('.pi-check')).toBeInTheDocument();
    // Current step (analyzed = index 2) → its 1-based number.
    expect(steps[2]).toHaveClass('is-current');
    expect(steps[2]?.querySelector('.fe-pipeline-marker')?.textContent).toBe(
      '3',
    );
  });

  it('labels the tracker region for assistive tech', () => {
    renderWithProviders(<IngestPipeline status="uploaded" />);
    expect(
      screen.getByRole('list', { name: 'Form ingest pipeline' }),
    ).toBeInTheDocument();
  });
});
