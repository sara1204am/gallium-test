import type { FieldType } from '@ga10/shared';
import type { FieldDefinition } from './types';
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
import { Ga10FormsConsent } from './fields/Ga10FormsConsent';
import { Ga10FormsRating } from './fields/Ga10FormsRating';
import { Ga10FormsMatrix } from './fields/Ga10FormsMatrix';
import { Ga10FormsGroup } from './fields/Ga10FormsGroup';
import formEngineConfig from '@/../form-engine.config';

// REQ-14 / REQ-16: registry entry is now `{ component, viewComponent }` so the
// same field type can render across the six modes (form/view/card/table/print/summary).
// Plugins from `apps/web/form-engine.config.ts` are merged in below so they
// can override or extend the built-in set.
export const fieldRegistry = new Map<FieldType, FieldDefinition>([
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
  ['consent', Ga10FormsConsent],
  ['rating', Ga10FormsRating],
  ['matrix', Ga10FormsMatrix],
  ['group', Ga10FormsGroup],
]);

for (const plugin of formEngineConfig.plugins) {
  fieldRegistry.set(plugin.type as FieldType, plugin.field);
}
