import { createElement } from 'react';
import type { ColumnDef, Row } from './types';

function getNestedValue(row: Row, key: string): unknown {
  return key.split('.').reduce<unknown>((acc, part) => {
    if (acc === null || acc === undefined || typeof acc !== 'object') return undefined;
    return (acc as Record<string, unknown>)[part];
  }, row);
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export async function exportToPdf(filename: string, columns: ColumnDef[], rows: Row[]) {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import('@react-pdf/renderer');
  const visibleCols = columns.filter((c) => !c.hidden).slice(0, 8);
  const styles = StyleSheet.create({
    page: { padding: 24, fontSize: 9, fontFamily: 'Helvetica', color: '#111827' },
    title: { fontSize: 16, fontWeight: 700, marginBottom: 4 },
    meta: { fontSize: 9, color: '#6b7280', marginBottom: 14 },
    table: { borderWidth: 1, borderColor: '#e5e7eb' },
    row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
    header: { backgroundColor: '#f3f4f6' },
    cell: { flexGrow: 1, flexBasis: 0, padding: 5, minHeight: 20 },
    headerText: { fontWeight: 700 },
  });

  const doc = createElement(
    Document,
    null,
    createElement(
      Page,
      { size: 'A4', orientation: 'landscape', style: styles.page },
      createElement(Text, { style: styles.title }, filename),
      createElement(Text, { style: styles.meta }, `${new Date().toLocaleString()} · ${rows.length} records`),
      createElement(
        View,
        { style: styles.table },
        createElement(
          View,
          { style: [styles.row, styles.header] },
          ...visibleCols.map((col) =>
            createElement(
              View,
              { key: col.key, style: styles.cell },
              createElement(Text, { style: styles.headerText }, col.header),
            ),
          ),
        ),
        ...rows.slice(0, 500).map((row, index) =>
          createElement(
            View,
            { key: String(row.id ?? index), style: styles.row, wrap: false },
            ...visibleCols.map((col) =>
              createElement(
                View,
                { key: col.key, style: styles.cell },
                createElement(Text, null, displayValue(getNestedValue(row, col.key))),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  const blob = await pdf(doc).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
