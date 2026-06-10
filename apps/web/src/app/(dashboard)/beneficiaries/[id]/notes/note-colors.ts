import type { NoteColor } from '@/lib/api/beneficiary-detail';

// Sticky-note palette (bg / header / ink) — matches the prototype NOTE_COLORS.
export const NOTE_COLORS: Record<NoteColor, { bg: string; head: string; ink: string }> = {
  yellow: { bg: '#fef9c3', head: '#fdef8a', ink: '#854d0e' },
  pink: { bg: '#fce7f3', head: '#fbcfe8', ink: '#9d174d' },
  blue: { bg: '#dbeafe', head: '#bfdbfe', ink: '#1e40af' },
  green: { bg: '#dcfce7', head: '#bbf7d0', ink: '#166534' },
  purple: { bg: '#ede9fe', head: '#ddd6fe', ink: '#5b21b6' },
  orange: { bg: '#ffedd5', head: '#fed7aa', ink: '#9a3412' },
};

export const NOTE_PALETTE: NoteColor[] = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
