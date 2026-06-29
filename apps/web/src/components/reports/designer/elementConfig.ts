import type { ElementType, ElementStyle } from '@ga10/shared';

export interface ElementTypeConfig {
  type: ElementType;
  /** Unique palette id. Defaults to `type`; required when several entries share
   *  a `type` (e.g. the shape variants which are all `type: 'shape'`). */
  id?: string;
  label: string;
  description: string;
  icon: string;
  defaultProps: Record<string, unknown>;
  /** Default element style applied on insert (e.g. shape fill/border). */
  defaultStyle?: ElementStyle;
  w: number;
  h: number;
}

export const ELEMENT_TYPES: ElementTypeConfig[] = [
  {
    type: 'text',
    label: 'Texto',
    description: 'Texto estático o vinculado a un campo',
    icon: 'pi pi-align-left',
    // No default content — a new text starts empty (shows only its placeholder on
    // the canvas) so the author isn't left deleting a "Texto nuevo" string.
    defaultProps: { content: '' },
    w: 150, h: 30,
  },
  {
    type: 'number',
    label: 'Número',
    description: 'Valor numérico con formato (decimales, separador, prefijo…)',
    icon: 'pi pi-sort-numeric-up',
    // No default value — a new number starts empty (shows its placeholder, not "0");
    // the formatting defaults still apply once a value/binding is set.
    defaultProps: { decimals: 2, thousandsSeparator: true, prefix: '', suffix: '', showSign: false },
    w: 120, h: 30,
  },
  {
    type: 'table',
    label: 'Tabla',
    description: 'Datos tabulares con columnas configurables',
    icon: 'pi pi-table',
    defaultProps: { columns: [] },
    w: 300, h: 150,
  },
  {
    type: 'pivot',
    label: 'Tabla pivote',
    description: 'Matriz cruzada: filas × columnas con un valor agregado',
    icon: 'pi pi-th-large',
    defaultProps: { rowField: '', colField: '', valueField: '', agg: 'sum', rowTotals: true, colTotals: true },
    w: 320, h: 160,
  },
  {
    type: 'chart',
    label: 'Gráfico',
    description: 'Visualización de datos: barras, línea, torta…',
    icon: 'pi pi-chart-bar',
    defaultProps: { chartType: 'bar' },
    w: 280, h: 200,
  },
  {
    type: 'image',
    label: 'Imagen',
    description: 'Imagen estática o dinámica por URL',
    icon: 'pi pi-image',
    defaultProps: { src: '', fit: 'contain' },
    w: 150, h: 100,
  },
  {
    type: 'qr',
    label: 'Código QR',
    description: 'QR generado desde un valor o campo',
    icon: 'pi pi-qrcode',
    // No default value — a new QR starts empty (the lint flags it until a value,
    // field or formula is set).
    defaultProps: { errorCorrection: 'M' },
    w: 80, h: 80,
  },
  {
    type: 'barcode',
    label: 'Código de barras',
    description: 'Barcode CODE128 u otros formatos',
    icon: 'pi pi-barcode',
    // No default value — a new barcode starts empty (lint-flagged until configured).
    defaultProps: { format: 'CODE128', showText: true },
    w: 160, h: 60,
  },
  {
    type: 'signature',
    label: 'Firma',
    description: 'Bloque de firma con nombre y cargo',
    icon: 'pi pi-pen-to-square',
    defaultProps: { signerName: 'Firmante', signerRole: '' },
    w: 180, h: 70,
  },
  {
    // Native interactive signature field. Its presence on the canvas turns on
    // the template's requiresInteractiveSignature flag at save, and its position is
    // translated into the signature field area at generation. Only one allowed.
    type: 'signature-field',
    label: 'Campo de firma',
    description: 'Campo de firma electrónica interactivo. Solo uno por plantilla.',
    icon: 'pi pi-verified',
    defaultProps: { signerRole: '', required: true },
    w: 200, h: 80,
  },
  {
    type: 'page-number',
    label: 'Nº de página',
    description: 'Numeración automática de páginas',
    icon: 'pi pi-hashtag',
    defaultProps: { prefix: 'Página ', suffix: '' },
    w: 100, h: 20,
  },
  // A single Shape element. The variant (rectangle | ellipse | line | band) is
  // chosen in the properties panel via props.shape and drawn by ElementRenderer.
  // `conditional` is intentionally omitted from the palette for now (the element
  // type still exists so older templates keep working).
  {
    type: 'shape',
    label: 'Forma',
    description: 'Caja, banda, línea o elipse',
    icon: 'pi pi-stop',
    defaultProps: { shape: 'rectangle' },
    defaultStyle: { borderWidth: 1, borderColor: '#111827' },
    w: 160, h: 90,
  },
];
