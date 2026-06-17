'use client';

import { useCallback, useState } from 'react';
import {
  ANONYMIZER_ENTITY_TYPES,
  type AnonymizerEntityType,
  type AnonymizerFieldRule,
} from '@ga10/shared/types/anonymizer';
import type { BulkCandidate } from '@/lib/api/anonymizer';

/** Per-table selection + field configuration. `fieldSel`/`fieldRules` are derived
 *  from the static field registry and are independent of whether the candidate
 *  rows have loaded; `selectedRows` requires the rows to be listed first. */
export interface TableState {
  selectedRows: Set<string>;
  fieldSel: Set<string>;
  fieldRules: Map<string, AnonymizerFieldRule>;
}

type StateByType = Record<AnonymizerEntityType, TableState>;

function emptyTable(): TableState {
  return { selectedRows: new Set(), fieldSel: new Set(), fieldRules: new Map() };
}

function initialState(): StateByType {
  const init = {} as StateByType;
  for (const t of ANONYMIZER_ENTITY_TYPES) init[t] = emptyTable();
  return init;
}

export interface BulkTablesState {
  byType: StateByType;
  toggleRow: (type: AnonymizerEntityType, id: string) => void;
  setAllRows: (type: AnonymizerEntityType, ids: string[] | null) => void;
  toggleField: (type: AnonymizerEntityType, name: string) => void;
  changeRule: (type: AnonymizerEntityType, rule: AnonymizerFieldRule) => void;
  applyRuleToSelected: (type: AnonymizerEntityType, rule: { kind: 'system' | 'custom'; presetId?: string }) => void;
  /** Selected ids of rows that are NOT already pending (eligible for a new job). */
  eligibleIds: (type: AnonymizerEntityType, rows: BulkCandidate[]) => string[];
  /** Count of selected rows skipped because a job is already in flight. */
  pendingCount: (type: AnonymizerEntityType, rows: BulkCandidate[]) => number;
  /** Rule payload sent to the API — every selected field, with its preset when
   *  assigned, otherwise `kind: 'none'` (worker applies the default redaction). */
  builtRules: (type: AnonymizerEntityType) => AnonymizerFieldRule[];
  /** A table is ready to run when it has ≥1 eligible row AND ≥1 built rule. */
  isConfigured: (type: AnonymizerEntityType, rows: BulkCandidate[]) => boolean;
  reset: () => void;
}

export function useBulkTablesState(): BulkTablesState {
  const [byType, setByType] = useState<StateByType>(initialState);

  const toggleRow = useCallback((type: AnonymizerEntityType, id: string) => {
    setByType((prev) => {
      const cur = prev[type];
      const selectedRows = new Set(cur.selectedRows);
      if (selectedRows.has(id)) selectedRows.delete(id);
      else selectedRows.add(id);
      return { ...prev, [type]: { ...cur, selectedRows } };
    });
  }, []);

  const setAllRows = useCallback((type: AnonymizerEntityType, ids: string[] | null) => {
    setByType((prev) => ({ ...prev, [type]: { ...prev[type], selectedRows: new Set(ids ?? []) } }));
  }, []);

  const toggleField = useCallback((type: AnonymizerEntityType, name: string) => {
    setByType((prev) => {
      const cur = prev[type];
      const fieldSel = new Set(cur.fieldSel);
      const fieldRules = new Map(cur.fieldRules);
      if (fieldSel.has(name)) {
        fieldSel.delete(name);
        fieldRules.delete(name);
      } else {
        fieldSel.add(name);
      }
      return { ...prev, [type]: { ...cur, fieldSel, fieldRules } };
    });
  }, []);

  const changeRule = useCallback((type: AnonymizerEntityType, rule: AnonymizerFieldRule) => {
    setByType((prev) => {
      const cur = prev[type];
      const fieldRules = new Map(cur.fieldRules);
      if (rule.kind === 'none') fieldRules.delete(rule.field);
      else fieldRules.set(rule.field, rule);
      return { ...prev, [type]: { ...cur, fieldRules } };
    });
  }, []);

  const applyRuleToSelected = useCallback(
    (type: AnonymizerEntityType, rule: { kind: 'system' | 'custom'; presetId?: string }) => {
      setByType((prev) => {
        const cur = prev[type];
        const fieldRules = new Map(cur.fieldRules);
        for (const f of cur.fieldSel) fieldRules.set(f, { field: f, kind: rule.kind, presetId: rule.presetId });
        return { ...prev, [type]: { ...cur, fieldRules } };
      });
    },
    [],
  );

  const eligibleIds = useCallback(
    (type: AnonymizerEntityType, rows: BulkCandidate[]) => {
      const sel = byType[type].selectedRows;
      return rows.filter((r) => sel.has(r.id) && !r.pending).map((r) => r.id);
    },
    [byType],
  );

  const pendingCount = useCallback(
    (type: AnonymizerEntityType, rows: BulkCandidate[]) => {
      const sel = byType[type].selectedRows;
      return rows.filter((r) => sel.has(r.id) && r.pending).length;
    },
    [byType],
  );

  const builtRules = useCallback(
    (type: AnonymizerEntityType): AnonymizerFieldRule[] => {
      const cur = byType[type];
      return Array.from(cur.fieldSel).map(
        (f) => cur.fieldRules.get(f) ?? { field: f, kind: 'none' as const },
      );
    },
    [byType],
  );

  const isConfigured = useCallback(
    (type: AnonymizerEntityType, rows: BulkCandidate[]) =>
      eligibleIds(type, rows).length >= 1 && builtRules(type).length >= 1,
    [eligibleIds, builtRules],
  );

  const reset = useCallback(() => setByType(initialState()), []);

  return {
    byType,
    toggleRow,
    setAllRows,
    toggleField,
    changeRule,
    applyRuleToSelected,
    eligibleIds,
    pendingCount,
    builtRules,
    isConfigured,
    reset,
  };
}
