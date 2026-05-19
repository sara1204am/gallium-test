// Shared inline styles for Ga10Forms field components. Centralised so the 15
// field types stay visually consistent without each pulling in CSS modules.
// Variables (`--color-*`, `--radius`, etc.) are declared at the layout level
// and respond to the theme + RTL direction.

import type { CSSProperties } from 'react';

export const fieldStyles: Record<string, CSSProperties> = {
  input: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 14,
    width: '100%',
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
  },
  optionGroup: { display: 'flex', flexDirection: 'column', gap: 6 },
  optionFieldset: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    border: 0,
    padding: 0,
    margin: 0,
    minInlineSize: 0,
  },
  optionLabel: {
    display: 'flex',
    alignItems: 'center',
    fontSize: 14,
    cursor: 'pointer',
    fontWeight: 'normal',
    color: 'var(--color-fg)',
  },
  optionInput: { width: 'auto', marginInlineEnd: 6 },
  singleCheckbox: { width: 'auto', alignSelf: 'flex-start' },
  switchWrap: { display: 'flex', alignItems: 'center', cursor: 'pointer', gap: 10 },
  switchInput: { position: 'absolute', opacity: 0, width: 0, height: 0 },
  switchTrack: {
    width: 40,
    height: 22,
    background: 'var(--color-border)',
    borderRadius: 11,
    position: 'relative',
    transition: 'background 0.2s',
    flexShrink: 0,
  },
  switchTrackOn: { background: 'var(--color-primary)' },
  switchThumb: {
    position: 'absolute',
    top: 3,
    insetInlineStart: 3,
    width: 16,
    height: 16,
    borderRadius: '50%',
    background: '#fff',
    transition: 'inset-inline-start 0.2s',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
  },
  switchThumbOn: { insetInlineStart: 21 },
  sigWrap: { display: 'flex', flexDirection: 'column', gap: 6 },
  sigCanvas: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    cursor: 'crosshair',
    touchAction: 'none',
    background: '#fff',
    maxWidth: '100%',
  },
  sigCanvasInvalid: { borderColor: 'var(--color-danger)' },
  sigClear: {
    alignSelf: 'flex-end',
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '3px 10px',
    fontSize: 12,
    cursor: 'pointer',
    color: 'var(--color-muted)',
  },
};
