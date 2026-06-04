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
    defaultProps: { content: 'Texto nuevo' },
    w: 150, h: 30,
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
    defaultProps: { value: '[QR sin configurar]', errorCorrection: 'M' },
    w: 80, h: 80,
  },
  {
    type: 'barcode',
    label: 'Código de barras',
    description: 'Barcode CODE128 u otros formatos',
    icon: 'pi pi-barcode',
    defaultProps: { value: '123456789', format: 'CODE128', showText: true },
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
    type: 'page-number',
    label: 'Nº de página',
    description: 'Numeración automática de páginas',
    icon: 'pi pi-hashtag',
    defaultProps: { prefix: 'Página ', suffix: '' },
    w: 100, h: 20,
  },
  {
    type: 'subreport',
    label: 'Subreporte',
    description: 'Incrusta otro template como sección',
    icon: 'pi pi-file',
    defaultProps: { templateId: '' },
    w: 200, h: 100,
  },
  // ── Shapes ─────────────────────────────────────────────────────────────────
  // All four are `type: 'shape'`; the variant is carried in `defaultProps.shape`
  // and rendered by ElementRenderer. `conditional` is intentionally omitted from
  // the palette for now (the element type still exists for older templates).
  {
    type: 'shape',
    id: 'shapeRectangle',
    label: 'Rectángulo',
    description: 'Una caja o rectángulo con borde',
    icon: 'pi pi-stop',
    defaultProps: { shape: 'rectangle' },
    defaultStyle: { borderWidth: 1, borderColor: '#111827' },
    w: 160, h: 90,
  },
  {
    type: 'shape',
    id: 'shapeBand',
    label: 'Banda',
    description: 'Una banda o franja de color rellena',
    icon: 'pi pi-minus',
    defaultProps: { shape: 'band' },
    defaultStyle: { backgroundColor: '#3b82f6' },
    w: 240, h: 28,
  },
  {
    type: 'shape',
    id: 'shapeLine',
    label: 'Línea',
    description: 'Una línea divisoria horizontal',
    icon: 'pi pi-arrows-h',
    defaultProps: { shape: 'line' },
    defaultStyle: { borderWidth: 2, borderColor: '#111827' },
    w: 200, h: 8,
  },
  {
    type: 'shape',
    id: 'shapeEllipse',
    label: 'Elipse',
    description: 'Un círculo o elipse',
    icon: 'pi pi-circle',
    defaultProps: { shape: 'ellipse' },
    defaultStyle: { borderWidth: 1, borderColor: '#111827' },
    w: 120, h: 120,
  },
];
