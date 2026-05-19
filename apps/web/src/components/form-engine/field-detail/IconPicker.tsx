'use client';

// Form Engine — Material Symbols icon picker.
//
// FE-5 (field-detail panel). A curated grid of NGO / social-services icons
// with a free-text filter. Behavioural spec:
// casper-zn45/form-engine-ui/lib/fe-icon-picker.js.
//
// The Casper tool also searched the full ~4000-icon `material-symbols-names`
// list; the curated set covers the common NGO / social-services icons.
// FOLLOW-UP: if the full `material-symbols-names.json` asset is later ported
// to `public/lib/`, widen the filter to search it. Not in this stream's scope.

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { OverlayPanel } from 'primereact/overlaypanel';

/** Curated icon groups — ported verbatim from fe-icon-picker.js CURATED_ICONS. */
const CURATED_GROUPS: ReadonlyArray<{ groupKey: string; icons: string[] }> = [
  {
    groupKey: 'people',
    icons: [
      'person', 'group', 'groups', 'family_restroom', 'child_care',
      'child_friendly', 'escalator_warning', 'elderly', 'pregnant_woman',
      'supervisor_account', 'support_agent', 'psychology', 'school', 'work',
      'badge', 'face',
    ],
  },
  {
    groupKey: 'places',
    icons: [
      'home', 'apartment', 'business', 'domain', 'cottage', 'local_hospital',
      'location_city', 'location_on', 'place', 'store', 'roofing', 'foundation',
    ],
  },
  {
    groupKey: 'documents',
    icons: [
      'folder', 'folder_open', 'folder_special', 'folder_shared',
      'description', 'article', 'assignment', 'assignment_ind', 'fact_check',
      'gavel', 'edit_document', 'contract', 'menu_book', 'topic',
    ],
  },
  {
    groupKey: 'health',
    icons: [
      'medical_services', 'health_and_safety', 'healing', 'vaccines',
      'medication', 'monitor_heart', 'ecg_heart', 'sick', 'accessible',
      'psychology_alt', 'emergency', 'local_pharmacy',
    ],
  },
  {
    groupKey: 'communication',
    icons: [
      'chat', 'mail', 'phone', 'forum', 'language', 'translate', 'contacts',
      'call', 'question_answer', 'sms',
    ],
  },
  {
    groupKey: 'status',
    icons: [
      'warning', 'error', 'info', 'check_circle', 'cancel', 'pending', 'done',
      'schedule', 'priority_high', 'report', 'flag', 'notifications',
    ],
  },
  {
    groupKey: 'misc',
    icons: [
      'settings', 'search', 'add', 'edit', 'delete', 'save', 'download',
      'upload', 'print', 'filter_list', 'sort', 'refresh', 'visibility',
      'lock', 'key', 'shield', 'verified', 'star',
    ],
  },
];

const ALL_ICONS: string[] = CURATED_GROUPS.flatMap((g) => g.icons);

interface IconPickerProps {
  /** The currently-bound icon name, or `null`. */
  value: string | null;
  onChange: (icon: string | null) => void;
  disabled?: boolean;
}

/** Inline icon-picker trigger + overlay. */
export function IconPicker({ value, onChange, disabled }: IconPickerProps) {
  const t = useTranslations('formEngine.editor.iconPicker');
  const overlay = useRef<OverlayPanel>(null);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return ALL_ICONS.filter((name) => name.includes(q));
  }, [query]);

  return (
    <>
      <Button
        type="button"
        size="small"
        outlined
        disabled={disabled}
        onClick={(e) => overlay.current?.toggle(e)}
        aria-label={t('open')}
      >
        <span className="material-symbols-outlined" aria-hidden style={styles.triggerIcon}>
          {value ?? 'add_reaction'}
        </span>
        <span style={styles.triggerLabel}>{value ?? t('choose')}</span>
      </Button>
      <OverlayPanel ref={overlay} dismissable style={{ maxWidth: 320 }}>
        <div style={styles.searchRow}>
          <InputText
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            style={{ flex: 1 }}
          />
          {value && (
            <Button
              type="button"
              size="small"
              text
              severity="danger"
              label={t('clear')}
              onClick={() => {
                onChange(null);
                overlay.current?.hide();
              }}
            />
          )}
        </div>

        {filtered ? (
          <div style={styles.grid} role="listbox" aria-label={t('results')}>
            {filtered.length === 0 ? (
              <p style={styles.empty}>{t('noResults')}</p>
            ) : (
              filtered.map((name) => (
                <IconCell
                  key={name}
                  name={name}
                  selected={name === value}
                  onPick={() => {
                    onChange(name);
                    overlay.current?.hide();
                  }}
                />
              ))
            )}
          </div>
        ) : (
          CURATED_GROUPS.map((g) => (
            <div key={g.groupKey} style={styles.group}>
              <p style={styles.groupHeading}>{t(`group.${g.groupKey}`)}</p>
              <div style={styles.grid} role="listbox" aria-label={t(`group.${g.groupKey}`)}>
                {g.icons.map((name) => (
                  <IconCell
                    key={name}
                    name={name}
                    selected={name === value}
                    onPick={() => {
                      onChange(name);
                      overlay.current?.hide();
                    }}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </OverlayPanel>
    </>
  );
}

function IconCell({
  name,
  selected,
  onPick,
}: {
  name: string;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      title={name}
      onClick={onPick}
      style={{ ...styles.cell, ...(selected ? styles.cellSelected : {}) }}
    >
      <span className="material-symbols-outlined" aria-hidden style={styles.cellIcon}>
        {name}
      </span>
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  triggerIcon: { fontSize: 18, marginInlineEnd: 4 },
  triggerLabel: { fontSize: 12 },
  searchRow: { display: 'flex', gap: 6, marginBottom: 8 },
  group: { marginBottom: 8 },
  groupHeading: {
    margin: '0 0 4px',
    fontSize: 10,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(8, 1fr)',
    gap: 2,
  },
  cell: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: '1',
    background: 'transparent',
    border: '1px solid transparent',
    borderRadius: 4,
    cursor: 'pointer',
  },
  cellSelected: {
    borderColor: 'var(--color-primary)',
    background: 'var(--color-bg-2)',
  },
  cellIcon: { fontSize: 18, color: 'var(--color-fg)' },
  empty: { fontSize: 12, color: 'var(--color-muted)', gridColumn: '1 / -1' },
};
