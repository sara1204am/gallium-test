'use client';

import type { ReactNode } from 'react';
import type { Row } from '../types';
import { cl } from '../styles';

// ─── Expanded-row detail ───────────────────────────────────────────────────────

interface ExpandedDetailProps<R extends Row> {
  row: R;
  colSpan: number;
  renderExpandedRow?: (row: R) => ReactNode;
}

export function ExpandedDetail<R extends Row>({ row, colSpan, renderExpandedRow }: ExpandedDetailProps<R>) {
  return (
    <tr className={cl.expandedRow}>
      <td colSpan={colSpan} className={cl.expandedCell}>
        {renderExpandedRow?.(row)}
      </td>
    </tr>
  );
}
