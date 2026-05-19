import type { Meta, StoryObj } from '@storybook/nextjs';
import { NextIntlClientProvider } from 'next-intl';
import type { WorkbenchForm } from '@ga10/shared';
import enMessages from '../../messages/en.json';
import { IngestPipeline } from '../components/form-engine/workbench/IngestPipeline';
import { WorkbenchFormList } from '../components/form-engine/workbench/WorkbenchFormList';

// FE-4 Form Engine workbench primitives. These components are presentational
// (data passed as props) so they story cleanly without the API layer. The
// data-fetching screens (ProjectDashboard / WorkbenchClient) need TanStack
// Query + live endpoints and are covered by RTL tests instead.

function withIntl(locale: 'en' | 'ar' = 'en') {
  return function Decorator(Story: () => React.ReactElement) {
    return (
      <NextIntlClientProvider locale={locale} messages={enMessages}>
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          style={{ maxWidth: 560, padding: 16 }}
        >
          <Story />
        </div>
      </NextIntlClientProvider>
    );
  };
}

const NOW = '2026-05-15T12:00:00.000Z';

function form(overrides: Partial<WorkbenchForm>): WorkbenchForm {
  return {
    id: 'wf-1',
    projectId: 'proj-1',
    componentId: 'cmp-1',
    serviceId: null,
    formId: 'intake_form',
    title: 'Intake Form',
    titleI18n: null,
    uid: 'a1b2c3d4',
    fileName: 'intake.pdf',
    fileSize: 240_000,
    fileType: 'application/pdf',
    fileKey: 'form-engine/proj-1/intake.pdf',
    status: 'ready',
    serviceGroup: null,
    fields: [
      { type: 'text', key: 'full_name', label: 'forms.full_name' },
      { type: 'text', key: 'address', label: 'forms.address' },
    ],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: 'Child welfare intake form',
    detectedLanguages: ['en', 'fr'],
    confidence: 0.91,
    analyzeError: null,
    schema: null,
    role: 'data-collection',
    currentVersion: 2,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

// ─── IngestPipeline ──────────────────────────────────────────────────────────

const pipelineMeta: Meta<typeof IngestPipeline> = {
  title: 'Form Engine/IngestPipeline',
  component: IngestPipeline,
  decorators: [withIntl()],
};
export default pipelineMeta;
type PipelineStory = StoryObj<typeof IngestPipeline>;

export const Uploaded: PipelineStory = {
  args: { form: form({ status: 'uploaded', detectedType: null, confidence: null }) },
};

export const Analyzing: PipelineStory = {
  args: { form: form({ status: 'analyzing' }) },
};

export const Ready: PipelineStory = {
  args: { form: form({ status: 'ready' }) },
};

export const Approved: PipelineStory = {
  args: { form: form({ status: 'approved' }) },
};

export const AnalyzeFailed: PipelineStory = {
  args: {
    form: form({
      status: 'uploaded',
      analyzeError: 'The document could not be read (corrupt PDF).',
    }),
  },
};

// ─── WorkbenchFormList ───────────────────────────────────────────────────────

export const FormList: StoryObj<typeof WorkbenchFormList> = {
  render: () => (
    <WorkbenchFormList
      forms={[
        form({ id: 'wf-1', title: 'Intake Form', status: 'ready' }),
        form({
          id: 'wf-2',
          formId: 'closing_report',
          title: 'Closing Report',
          status: 'analyzing',
        }),
        form({
          id: 'wf-cf',
          formId: 'component_common_fields',
          title: 'General Information',
          role: 'common-fields',
          status: 'approved',
          uid: 'ffff0000',
        }),
      ]}
      selectedFormId="wf-1"
      onSelect={() => {}}
      onDelete={() => {}}
    />
  ),
};
