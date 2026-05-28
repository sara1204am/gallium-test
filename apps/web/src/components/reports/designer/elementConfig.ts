import type { ElementType } from '@ga10/shared';

export interface ElementTypeConfig {
  type: ElementType;
  label: string;
  description: string;
  icon: string;
  defaultProps: Record<string, unknown>;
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
  {
    type: 'conditional',
    label: 'Condicional',
    description: 'Muestra u oculta contenido según condición',
    icon: 'pi pi-code',
    defaultProps: { condition: '', isGroup: false },
    w: 200, h: 80,
  },
];
