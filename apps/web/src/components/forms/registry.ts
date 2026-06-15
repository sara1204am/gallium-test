import type { FieldType } from '@ga10/shared';
import type { FieldDefinition } from './types';
import { Ga10FormsText } from './fields/Ga10FormsText';
import { Ga10FormsTextarea } from './fields/Ga10FormsTextarea';
import { Ga10FormsNumber } from './fields/Ga10FormsNumber';
import { Ga10FormsEmail } from './fields/Ga10FormsEmail';
import { Ga10FormsPassword } from './fields/Ga10FormsPassword';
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
import { Ga10FormsRichText } from './fields/Ga10FormsRichText';
import { Ga10FormsMessage } from './fields/Ga10FormsMessage';
import { Ga10FormsCalculate } from './fields/Ga10FormsCalculate';
import { Ga10FormsHidden } from './fields/Ga10FormsHidden';
// Tier-2 renderers pulled forward from the zn45 roadmap (D-09 → implemented).
import { Ga10FormsMap } from './fields/Ga10FormsMap';
import { Ga10FormsSlider } from './fields/Ga10FormsSlider';
import { Ga10FormsAutocomplete } from './fields/Ga10FormsAutocomplete';
import { Ga10FormsMaskedText } from './fields/Ga10FormsMaskedText';
import { Ga10FormsTime } from './fields/Ga10FormsTime';
import { Ga10FormsMultipleUpload } from './fields/Ga10FormsMultipleUpload';

// REQ-14 / REQ-16: each registry entry is `{ component, viewComponent }` so the
// same field type can render across the six modes (form/view/card/table/print/
// summary). The renderer looks a type up here, falling back to an "unsupported"
// note when the type is unknown.
export const fieldRegistry = new Map<FieldType, FieldDefinition>([
  ['text', Ga10FormsText],
  ['textarea', Ga10FormsTextarea],
  ['number', Ga10FormsNumber],
  ['email', Ga10FormsEmail],
  ['password', Ga10FormsPassword],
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
  // New built-ins introduced by the Form Engine rebuild.
  ['rich-text', Ga10FormsRichText],
  ['message', Ga10FormsMessage],
  ['calculate', Ga10FormsCalculate],
  ['hidden', Ga10FormsHidden],
  // Tier-2 renderers pulled forward from the zn45 roadmap (D-09 → implemented).
  ['map', Ga10FormsMap],
  ['slider', Ga10FormsSlider],
  ['autocomplete', Ga10FormsAutocomplete],
  ['masked-text', Ga10FormsMaskedText],
  ['time', Ga10FormsTime],
  ['multiple-upload', Ga10FormsMultipleUpload],
  // `select-input` is the cascading/dependent select — reuses the select renderer,
  // which already filters options by `catalog.dependsOn` (REQ-31).
  ['select-input', Ga10FormsSelect],
]);
