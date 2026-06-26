'use client';

// Form Engine — Editor center pane (spec §6.3).
//
// Two tabs — Fields and Columns. Fields hosts the searchable, reorderable field
// list; Columns hosts the user-defined column manager. The tab strip shows the
// leaf-field count next to "Fields".

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { isLeafField, type ColumnDef, type FieldElement } from '@ga10/shared';
import type { AuthoringContainer, FormEngineFieldType } from '@ga10/shared';
import type { EditorElement } from './field-element';
import { FieldList } from './FieldList';
import { TableColumnsPanel } from './TableColumnsPanel';

export type CenterTab = 'fields' | 'columns';

export interface CenterPanelProps {
  tab: CenterTab;
  onTabChange: (tab: CenterTab) => void;
  elements: EditorElement[];
  columns: ColumnDef[];
  schema: FieldElement[];
  selectedCid: string | null;
  issueCids: ReadonlySet<string>;
  catalogNames: Record<string, string>;
  readOnly: boolean;
  onSelect: (cid: string) => void;
  onAddType: (type: FormEngineFieldType) => void;
  onAddSection: () => void;
  onDuplicate: (cid: string) => void;
  onRemove: (cid: string) => void;
  onMove: (cid: string, direction: -1 | 1) => void;
  onReorder: (fromCid: string, toCid: string, intoContainer?: boolean) => void;
  onGroup: (cids: ReadonlySet<string>, type: AuthoringContainer['type']) => void;
  onUngroup: (cid: string) => void;
  onAddColumn: (name: string, type: ColumnDef['type']) => void;
  onRemoveColumn: (id: string) => void;
}

export function CenterPanel({
  tab,
  onTabChange,
  elements,
  columns,
  schema,
  selectedCid,
  issueCids,
  catalogNames,
  readOnly,
  onSelect,
  onAddType,
  onAddSection,
  onDuplicate,
  onRemove,
  onMove,
  onReorder,
  onGroup,
  onUngroup,
  onAddColumn,
  onRemoveColumn,
}: CenterPanelProps) {
  const t = useTranslations('formEngine.editor');
  const fieldCount = elements.filter((e) => isLeafField(e.element)).length;

  return (
    <div className="fe-ed-pane is-center">
      <div className="fe-ed-tabs" role="tablist">
        <Button
          type="button"
          text
          role="tab"
          aria-selected={tab === 'fields'}
          className={`fe-ed-tab${tab === 'fields' ? ' is-active' : ''}`}
          onClick={() => onTabChange('fields')}
        >
          {t('tabs.fields')}
          <span className="fe-ed-tab-count">{fieldCount}</span>
        </Button>
        <Button
          type="button"
          text
          role="tab"
          aria-selected={tab === 'columns'}
          className={`fe-ed-tab${tab === 'columns' ? ' is-active' : ''}`}
          onClick={() => onTabChange('columns')}
        >
          {t('tabs.columns')}
        </Button>
      </div>

      {tab === 'fields' ? (
        <FieldList
          elements={elements}
          selectedCid={selectedCid}
          issueCids={issueCids}
          catalogNames={catalogNames}
          readOnly={readOnly}
          onSelect={onSelect}
          onAddType={onAddType}
          onAddSection={onAddSection}
          onDuplicate={onDuplicate}
          onRemove={onRemove}
          onMove={onMove}
          onReorder={onReorder}
          onGroup={onGroup}
          onUngroup={onUngroup}
        />
      ) : (
        <TableColumnsPanel
          columns={columns}
          schema={schema}
          readOnly={readOnly}
          onAdd={onAddColumn}
          onRemove={onRemoveColumn}
        />
      )}
    </div>
  );
}
