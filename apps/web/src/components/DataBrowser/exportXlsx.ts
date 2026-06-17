import type { ColumnDef, Row } from './types';
import { cellExportValue } from './exportValue';

export async function exportToXlsx(filename: string, columns: ColumnDef[], rows: Row[]) {
  // Dynamic import to avoid SSR issues and keep bundle lean
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');

  const visibleCols = columns.filter((c) => !c.hidden);

  ws.addRow(visibleCols.map((c) => c.header));
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF3F4F6' },
  };

  for (const row of rows) {
    ws.addRow(
      visibleCols.map((c) => {
        const val = cellExportValue(c, row);
        if (val === null || val === undefined) return '';
        if (val instanceof Date) return val;
        if (typeof val === 'number') return val;
        if (typeof val === 'boolean') return val ? 'Yes' : 'No';
        return String(val);
      }),
    );
  }

  visibleCols.forEach((_, i) => {
    const col = ws.getColumn(i + 1);
    col.width = 20;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
