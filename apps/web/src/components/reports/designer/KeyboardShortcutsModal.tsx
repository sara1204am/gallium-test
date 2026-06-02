'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';

interface KeyboardShortcutsModalProps {
  visible: boolean;
  onHide: () => void;
}

// Module-scope holds translation KEYS only — resolved with t() inside render.
// `keys` arrays are keyboard glyphs and are NOT translatable.
interface Shortcut { actionKey: string; keys: string[] }
interface ShortcutSection { titleKey: string; shortcuts: Shortcut[] }

const SECTIONS: ShortcutSection[] = [
  {
    titleKey: 'sectionEditing',
    shortcuts: [
      { actionKey: 'undo', keys: ['Ctrl', 'Z'] },
      { actionKey: 'redo', keys: ['Ctrl', 'Y'] },
      { actionKey: 'copy', keys: ['Ctrl', 'C'] },
      { actionKey: 'cut', keys: ['Ctrl', 'X'] },
      { actionKey: 'paste', keys: ['Ctrl', 'V'] },
      { actionKey: 'duplicate', keys: ['Ctrl', 'D'] },
      { actionKey: 'delete', keys: ['Delete'] },
      { actionKey: 'selectAll', keys: ['Ctrl', 'A'] },
    ],
  },
  {
    titleKey: 'sectionElements',
    shortcuts: [
      { actionKey: 'group', keys: ['Ctrl', 'G'] },
      { actionKey: 'ungroup', keys: ['Ctrl', 'Shift', 'G'] },
      { actionKey: 'lockUnlock', keys: ['Ctrl', 'L'] },
      { actionKey: 'bringToFront', keys: ['Ctrl', 'Shift', ']'] },
      { actionKey: 'raiseLayer', keys: ['Ctrl', ']'] },
      { actionKey: 'lowerLayer', keys: ['Ctrl', '['] },
      { actionKey: 'sendToBack', keys: ['Ctrl', 'Shift', '['] },
    ],
  },
  {
    titleKey: 'sectionMovement',
    shortcuts: [
      { actionKey: 'move1pt', keys: ['↑ ↓ ← →'] },
      { actionKey: 'move10pt', keys: ['Shift', '↑ ↓ ← →'] },
      { actionKey: 'deselect', keys: ['Esc'] },
    ],
  },
  {
    titleKey: 'sectionView',
    shortcuts: [
      { actionKey: 'zoomIn', keys: ['Ctrl', '+'] },
      { actionKey: 'zoomOut', keys: ['Ctrl', '-'] },
      { actionKey: 'fitToPage', keys: ['Ctrl', '0'] },
      { actionKey: 'zoom100', keys: ['Ctrl', '1'] },
    ],
  },
  {
    titleKey: 'sectionFile',
    shortcuts: [
      { actionKey: 'save', keys: ['Ctrl', 'S'] },
      { actionKey: 'preview', keys: ['Ctrl', 'P'] },
      { actionKey: 'keyboardShortcuts', keys: ['?'] },
    ],
  },
];

function Keys({ keys }: { keys: string[] }) {
  return (
    <span style={{ display: 'flex', gap: 3, alignItems: 'center', flexWrap: 'wrap' }}>
      {keys.map((k, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span style={{ fontSize: 9, color: 'var(--color-text-secondary)' }}>+</span>}
          <kbd style={{
            display: 'inline-block',
            padding: '1px 5px',
            fontSize: 11,
            fontFamily: 'monospace',
            background: 'var(--color-surface-secondary, #f3f4f6)',
            border: '1px solid var(--color-border, #e5e7eb)',
            borderBottom: '2px solid var(--color-border, #e5e7eb)',
            borderRadius: 4,
            color: 'var(--color-text-primary)',
          }}>
            {k}
          </kbd>
        </React.Fragment>
      ))}
    </span>
  );
}

export function KeyboardShortcutsModal({ visible, onHide }: KeyboardShortcutsModalProps) {
  const t = useTranslations('reports.designer.shortcuts');
  return (
    <Dialog
      header={t('title')}
      visible={visible}
      onHide={onHide}
      style={{ width: 560 }}
      modal
      dismissableMask
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        {SECTIONS.map((section) => (
          <div key={section.titleKey}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t(section.titleKey)}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {section.shortcuts.map((s) => (
                  <tr key={s.actionKey}>
                    <td style={{ padding: '4px 0', fontSize: 12, color: 'var(--color-text-primary)' }}>{t(s.actionKey)}</td>
                    <td style={{ padding: '4px 0', textAlign: 'right' }}>
                      <Keys keys={s.keys} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
