// FE-5 — Storybook story for the Form Engine visual schema editor.
//
// Wraps the editor in a NextIntlClientProvider (real `en` messages) + a
// fresh QueryClient so the TanStack Query hooks resolve the mock fixtures.

import type { Meta, StoryObj } from '@storybook/nextjs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../messages/en.json';
import { EditorInner } from '../components/form-engine/editor/FormEngineEditor';
import {
  mockCatalogs,
  mockWorkbenchForm,
} from '../components/form-engine/editor/mock-data';

const meta: Meta<typeof EditorInner> = {
  title: 'Form Engine/Form Editor',
  component: EditorInner,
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
            <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
              <Story />
            </div>
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
    },
  ],
};

export default meta;
type Story = StoryObj<typeof EditorInner>;

/** The editor populated with the sample Beneficiary Intake form. */
export const Default: Story = {
  args: {
    form: mockWorkbenchForm('aaaaaaaa'),
    catalogsOverride: mockCatalogs(),
  },
};

/** An empty form — exercises the "Add field" empty state. */
export const EmptyForm: Story = {
  args: {
    form: { ...mockWorkbenchForm('bbbbbbbb'), fields: [] },
    catalogsOverride: mockCatalogs(),
  },
};

/** The common-fields (General Information) master form. */
export const CommonFieldsForm: Story = {
  args: {
    form: {
      ...mockWorkbenchForm('cccccccc'),
      title: 'General Information',
      role: 'common-fields',
    },
    catalogsOverride: mockCatalogs(),
  },
};

/** Arabic RTL — verifies logical properties keep the layout correct. */
export const ArabicRTL: Story = {
  name: 'Arabic RTL (dir=rtl)',
  args: {
    form: { ...mockWorkbenchForm('dddddddd'), detectedLanguages: ['ar', 'en'] },
    catalogsOverride: mockCatalogs(),
  },
  decorators: [
    (Story) => (
      <div dir="rtl" lang="ar">
        <Story />
      </div>
    ),
  ],
};
