import type { Meta, StoryObj } from '@storybook/nextjs';
import { http, HttpResponse } from 'msw';
import { FormRenderer } from '../components/FormRenderer';
import type { FormField } from '@ga10/shared';

const meta: Meta<typeof FormRenderer> = {
  title: 'Components/FormRenderer',
  component: FormRenderer,
  parameters: { layout: 'padded' },
  args: {
    onSubmit: async (_values) => { },
    submitLabel: 'Submit',
    enableAiSuggest: false,
  },
};

export default meta;
type Story = StoryObj<typeof FormRenderer>;

function singleField(field: FormField): Story {
  return { args: { fields: [field] } };
}

// ─── 15 field type stories ────────────────────────────────────────────────────

export const TextField: Story = singleField({ name: 'firstName', type: 'text', label: 'First name', placeholder: 'Jane', required: true });

export const TextareaField: Story = singleField({ name: 'notes', type: 'textarea', label: 'Notes', help: 'Add any additional information.', placeholder: 'Enter notes…' });

export const NumberField: Story = singleField({ name: 'age', type: 'number', label: 'Age', required: true, defaultValue: 30 });

export const EmailField: Story = singleField({ name: 'email', type: 'email', label: 'Email address', required: true, placeholder: 'jane@example.com' });

export const PhoneField: Story = singleField({ name: 'phone', type: 'phone', label: 'Phone number', placeholder: '+1 555 000 0000' });

export const DateField: Story = singleField({ name: 'dob', type: 'date', label: 'Date of birth', required: true });

export const DatetimeField: Story = singleField({ name: 'appointmentAt', type: 'datetime', label: 'Appointment', required: true });

export const SelectField: Story = singleField({
  name: 'country',
  type: 'select',
  label: 'Country',
  required: true,
  options: [{ value: 'es', label: 'Spain' }, { value: 'mx', label: 'Mexico' }, { value: 'ar', label: 'Argentina' }],
});

export const MultiselectField: Story = singleField({
  name: 'languages',
  type: 'multiselect',
  label: 'Languages spoken',
  options: [{ value: 'es', label: 'Spanish' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'French' }, { value: 'ar', label: 'Arabic' }],
});

export const RadioField: Story = singleField({
  name: 'gender',
  type: 'radio',
  label: 'Gender',
  options: [{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }, { value: 'O', label: 'Other' }],
});

export const CheckboxField: Story = singleField({ name: 'agreeTerms', type: 'checkbox', label: 'I agree to the terms', required: true });

export const SwitchField: Story = singleField({ name: 'notifications', type: 'switch', label: 'Email notifications' });

export const FileField: Story = singleField({ name: 'document', type: 'file', label: 'Upload document (PDF/Word)' });

export const ImageField: Story = singleField({ name: 'avatar', type: 'image', label: 'Profile photo' });

export const SignatureField: Story = singleField({ name: 'signature', type: 'signature', label: 'Signature', required: true });

// ─── All 15 field types in one form ──────────────────────────────────────────

export const AllFields: Story = {
  name: 'All 15 field types',
  args: {
    fields: [
      { name: 'text',        type: 'text',        label: 'Text' },
      { name: 'textarea',    type: 'textarea',    label: 'Textarea' },
      { name: 'number',      type: 'number',      label: 'Number' },
      { name: 'email',       type: 'email',       label: 'Email' },
      { name: 'phone',       type: 'phone',       label: 'Phone' },
      { name: 'date',        type: 'date',        label: 'Date' },
      { name: 'datetime',    type: 'datetime',    label: 'Datetime' },
      { name: 'select',      type: 'select',      label: 'Select', options: [{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }] },
      { name: 'multiselect', type: 'multiselect', label: 'Multiselect', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] },
      { name: 'radio',       type: 'radio',       label: 'Radio', options: [{ value: '1', label: 'One' }, { value: '2', label: 'Two' }] },
      { name: 'checkbox',    type: 'checkbox',    label: 'Checkbox' },
      { name: 'switch',      type: 'switch',      label: 'Switch' },
      { name: 'file',        type: 'file',        label: 'File' },
      { name: 'image',       type: 'image',       label: 'Image' },
      { name: 'signature',   type: 'signature',   label: 'Signature' },
    ] satisfies FormField[],
  },
};

// ─── MSW story — mocks /api/ai/suggest ────────────────────────────────────────

export const WithAISuggest: Story = {
  name: 'Text field with AI Suggest (MSW)',
  args: {
    fields: [{ name: 'occupation', type: 'text', label: 'Occupation', placeholder: 'e.g. Teacher' }],
    enableAiSuggest: true,
  },
  parameters: {
    msw: {
      handlers: [
        http.post('/api/ai/suggest', () =>
          HttpResponse.json({
            suggestions: [
              { value: 'Social worker', confidence: 0.92 },
              { value: 'Teacher', confidence: 0.85 },
              { value: 'Nurse', confidence: 0.78 },
            ],
          }),
        ),
      ],
    },
  },
};

// ─── Arabic RTL story ─────────────────────────────────────────────────────────

export const ArabicRTL: Story = {
  name: 'Arabic RTL (dir=rtl)',
  args: {
    fields: [
      { name: 'name', type: 'text', label: 'الاسم الكامل', placeholder: 'أدخل اسمك', required: true },
      { name: 'email', type: 'email', label: 'البريد الإلكتروني', placeholder: 'example@domain.com' },
      { name: 'gender', type: 'radio', label: 'الجنس', options: [{ value: 'M', label: 'ذكر' }, { value: 'F', label: 'أنثى' }] },
    ] satisfies FormField[],
  },
  decorators: [
    (Story) => (
      <div dir="rtl" lang="ar" style={{ fontFamily: 'system-ui, sans-serif' }}>
        <Story />
      </div>
    ),
  ],
};
