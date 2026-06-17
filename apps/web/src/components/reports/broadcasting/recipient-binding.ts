import type { ParameterDef } from '@ga10/shared';
import { type EntitySource, formatEntityLabel } from '../subscription/entity-sources';

export interface MappedRecipient {
  externalId: string;
  name: string;
  email?: string;
  binding: Record<string, string>;
}

/** The single param a template binds per recipient, or null if none is declared. */
export function recipientBindingParam(params: ParameterDef[]): ParameterDef | null {
  return params.find((p) => p.perRecipient) ?? null;
}

/** Map an entity row → recipient contact info + the per-recipient binding param value. */
export function mapEntityToRecipient(
  row: Record<string, unknown>,
  source: EntitySource,
  bindingParam: ParameterDef,
): MappedRecipient {
  const id = String(row[source.valueField] ?? '');
  const emailVal = source.emailField ? row[source.emailField] : undefined;
  return {
    externalId: id,
    name: formatEntityLabel(source.labelTemplate, row),
    email: emailVal != null && emailVal !== '' ? String(emailVal) : undefined,
    binding: { [bindingParam.name]: id },
  };
}
