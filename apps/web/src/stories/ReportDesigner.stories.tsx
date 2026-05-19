// RD-1 — Storybook story for the Report Designer authoring workspace.
//
// Wraps DesignerWorkspace in a NextIntlClientProvider (real `en` messages) + a
// fresh QueryClient. The cross-area client API (`report-designer.ts`) falls
// back to its `ReportCanvas`-schema-valid mocks when the RD-3/RD-4 endpoints
// are not reachable, so the workspace stories cleanly without a backend.

import type { Meta, StoryObj } from '@storybook/nextjs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReportCanvas } from '@ga10/shared';
import enMessages from '../../messages/en.json';
import { DesignerWorkspace } from '../components/report-designer';
import { blankCanvas } from '../lib/api/report-definition';

/** A canvas seeded with a title label, a detail table and a summary chart. */
function populatedCanvas(): ReportCanvas {
  const canvas = blankCanvas();
  canvas.dataSources = [{ id: 'main', queryKey: 'beneficiary-list' }];
  const title = canvas.bands.find((b) => b.kind === 'title');
  if (title) {
    title.elements = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'label',
        x: 24,
        y: 28,
        w: 320,
        h: 32,
        text: 'Beneficiary roster',
        style: { fontSize: 22, fontWeight: 'bold' },
      },
    ];
  }
  const detail = canvas.bands.find((b) => b.kind === 'detail');
  if (detail) {
    detail.repeatsOver = 'main';
    detail.elements = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        type: 'table',
        x: 24,
        y: 6,
        w: 540,
        h: 28,
        dataSourceId: 'main',
        columns: [
          { column: 'fullName', header: 'Full name' },
          { column: 'office', header: 'Office' },
        ],
      },
    ];
  }
  const summary = canvas.bands.find((b) => b.kind === 'summary');
  if (summary) {
    summary.elements = [
      {
        id: '33333333-3333-4333-8333-333333333333',
        type: 'chart',
        x: 24,
        y: 12,
        w: 360,
        h: 200,
        chartType: 'bar',
        dataSourceId: 'main',
        categoryColumn: 'office',
        valueColumns: ['gradeLevel'],
      },
    ];
  }
  return canvas;
}

const meta: Meta<typeof DesignerWorkspace> = {
  title: 'Report Designer/Designer Workspace',
  component: DesignerWorkspace,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => {
      const queryClient = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      });
      return (
        <QueryClientProvider client={queryClient}>
          <NextIntlClientProvider locale="en" messages={enMessages}>
            <Story />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
    },
  ],
};

export default meta;
type Story = StoryObj<typeof DesignerWorkspace>;

/** A brand-new report — the "start blank" empty banded canvas. */
export const BlankCanvas: Story = {
  args: {
    definition: null,
    initialCanvas: blankCanvas(),
  },
};

/** An existing draft report with elements across the title/detail/summary bands. */
export const PopulatedReport: Story = {
  args: {
    definition: {
      id: 'rd-demo',
      name: 'Beneficiary roster',
      description: 'A roster of beneficiaries grouped by office.',
      queryKey: 'beneficiary-list',
      canvas: populatedCanvas(),
      kind: 'report',
      tags: ['hr'],
      thumbnail: null,
      status: 'draft',
      version: 3,
      createdBy: 'u-1',
      createdAt: '2026-05-15T12:00:00.000Z',
      updatedAt: 0,
    },
    initialCanvas: populatedCanvas(),
  },
};

/** Arabic RTL — verifies the toolbar/palette/inspector use logical properties. */
export const ArabicRTL: Story = {
  name: 'Arabic RTL (dir=rtl)',
  args: {
    definition: null,
    initialCanvas: blankCanvas(),
  },
  decorators: [
    (Story) => (
      <div dir="rtl" lang="ar">
        <Story />
      </div>
    ),
  ],
};
