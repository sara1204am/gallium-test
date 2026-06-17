'use client';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { InputSwitch } from 'primereact/inputswitch';
import { Dropdown } from 'primereact/dropdown';
import type { ParameterDef } from '@ga10/shared';
import { resolveControlKind } from '../param-controls';
import { DateParamControl } from './DateParamControl';
import { EntityParamControl } from './EntityParamControl';

export function ParamControl({
  param,
  value,
  selectedLabel,
  onChange,
}: {
  param: ParameterDef;
  value: string;
  selectedLabel?: string; // for entity controls: label of the already-selected value
  onChange: (value: string) => void;
}) {
  const kind = resolveControlKind(param);
  const placeholder = param.default != null ? String(param.default) : '';

  switch (kind) {
    case 'entity':
      return <EntityParamControl source={param.source} value={value} selectedLabel={selectedLabel} onChange={onChange} />;
    case 'date':
      return <DateParamControl value={value} onChange={onChange} />;
    case 'enum':
      return (
        <Dropdown
          value={value}
          options={param.options ?? []}
          onChange={(e) => onChange((e.value as string) ?? '')}
          placeholder={placeholder}
          showClear={!param.required}
          className="w-full text-sm"
        />
      );
    case 'boolean':
      return <InputSwitch checked={value === 'true'} onChange={(e) => onChange(e.value ? 'true' : 'false')} />;
    case 'number':
      return (
        <InputNumber
          value={value === '' ? null : Number(value)}
          onValueChange={(e) => onChange(e.value == null ? '' : String(e.value))}
          placeholder={placeholder}
          className="w-full text-sm"
          inputClassName="w-full text-sm"
        />
      );
    default:
      return (
        <InputText
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full text-sm"
        />
      );
  }
}
