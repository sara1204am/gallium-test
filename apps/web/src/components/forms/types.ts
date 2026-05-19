import type { Control, FieldErrors } from 'react-hook-form';
import type { FormField } from '@ga10/shared';

export type FormValues = Record<string, unknown>;

export interface FieldComponentProps {
  field: FormField;
  control: Control<FormValues>;
  errors: FieldErrors<FormValues>;
  disabled?: boolean;
}

export type FieldComponent = (props: FieldComponentProps) => React.ReactNode;
