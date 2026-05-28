'use client';
import React from 'react';
import { Dialog } from 'primereact/dialog';

interface KeyboardShortcutsModalProps {
  visible: boolean;
  onHide: () => void;
}

interface Shortcut { action: string; keys: string[] }
interface ShortcutSection { title: string; shortcuts: Shortcut[] }

const SECTIONS: ShortcutSection[] = [
  {
    title: 'Edición',
    shortcuts: [
      { action: 'Deshacer', keys: ['Ctrl', 'Z'] },
      { action: 'Rehacer', keys: ['Ctrl', 'Y'] },
      { action: 'Copiar', keys: ['Ctrl', 'C'] },
      { action: 'Cortar', keys: ['Ctrl', 'X'] },
      { action: 'Pegar', keys: ['Ctrl', 'V'] },
      { action: 'Duplicar', keys: ['Ctrl', 'D'] },
      { action: 'Eliminar', keys: ['Delete'] },
      { action: 'Seleccionar todo', keys: ['Ctrl', 'A'] },
    ],
  },
  {
    title: 'Elementos',
    shortcuts: [
      { action: 'Agrupar', keys: ['Ctrl', 'G'] },
      { action: 'Desagrupar', keys: ['Ctrl', 'Shift', 'G'] },
      { action: 'Bloquear / Desbloquear', keys: ['Ctrl', 'L'] },
      { action: 'Traer al frente', keys: ['Ctrl', 'Shift', ']'] },
      { action: 'Subir capa', keys: ['Ctrl', ']'] },
      { action: 'Bajar capa', keys: ['Ctrl', '['] },
      { action: 'Enviar al fondo', keys: ['Ctrl', 'Shift', '['] },
    ],
  },
  {
    title: 'Movimiento',
    shortcuts: [
      { action: 'Mover 1pt', keys: ['↑ ↓ ← →'] },
      { action: 'Mover 10pt', keys: ['Shift', '↑ ↓ ← →'] },
      { action: 'Deseleccionar', keys: ['Esc'] },
    ],
  },
  {
    title: 'Vista',
    shortcuts: [
      { action: 'Zoom in', keys: ['Ctrl', '+'] },
      { action: 'Zoom out', keys: ['Ctrl', '-'] },
      { action: 'Ajustar a página', keys: ['Ctrl', '0'] },
      { action: '100%', keys: ['Ctrl', '1'] },
    ],
  },
  {
    title: 'Archivo',
    shortcuts: [
      { action: 'Guardar', keys: ['Ctrl', 'S'] },
      { action: 'Vista previa', keys: ['Ctrl', 'P'] },
      { action: 'Atajos de teclado', keys: ['?'] },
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
  return (
    <Dialog
      header="Atajos de teclado"
      visible={visible}
      onHide={onHide}
      style={{ width: 560 }}
      modal
      dismissableMask
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        {SECTIONS.map((section) => (
          <div key={section.title}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {section.title}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {section.shortcuts.map((s) => (
                  <tr key={s.action}>
                    <td style={{ padding: '4px 0', fontSize: 12, color: 'var(--color-text-primary)' }}>{s.action}</td>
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
