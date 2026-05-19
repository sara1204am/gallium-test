import type { FieldType } from '@ga10/shared';
import type { FieldComponent } from './types';
import { Ga10FormsText } from './fields/Ga10FormsText';
import { Ga10FormsTextarea } from './fields/Ga10FormsTextarea';
import { Ga10FormsNumber } from './fields/Ga10FormsNumber';
import { Ga10FormsEmail } from './fields/Ga10FormsEmail';
import { Ga10FormsPhone } from './fields/Ga10FormsPhone';
import { Ga10FormsDate } from './fields/Ga10FormsDate';
import { Ga10FormsDatetime } from './fields/Ga10FormsDatetime';
import { Ga10FormsSelect } from './fields/Ga10FormsSelect';
import { Ga10FormsMultiselect } from './fields/Ga10FormsMultiselect';
import { Ga10FormsRadio } from './fields/Ga10FormsRadio';
import { Ga10FormsCheckbox } from './fields/Ga10FormsCheckbox';
import { Ga10FormsSwitch } from './fields/Ga10FormsSwitch';
import { Ga10FormsFile } from './fields/Ga10FormsFile';
import { Ga10FormsImage } from './fields/Ga10FormsImage';
import { Ga10FormsSignature } from './fields/Ga10FormsSignature';

export const fieldRegistry = new Map<FieldType, FieldComponent>([
  ['text', Ga10FormsText],
  ['textarea', Ga10FormsTextarea],
  ['number', Ga10FormsNumber],
  ['email', Ga10FormsEmail],
  ['phone', Ga10FormsPhone],
  ['date', Ga10FormsDate],
  ['datetime', Ga10FormsDatetime],
  ['select', Ga10FormsSelect],
  ['multiselect', Ga10FormsMultiselect],
  ['radio', Ga10FormsRadio],
  ['checkbox', Ga10FormsCheckbox],
  ['switch', Ga10FormsSwitch],
  ['file', Ga10FormsFile],
  ['image', Ga10FormsImage],
  ['signature', Ga10FormsSignature],
]);
