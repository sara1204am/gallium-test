import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'must be a hex color');
const cssSize = z.string().max(20);

export const themeUpsertSchema = z.object({
  primary: hexColor,
  primaryFg: hexColor,
  bg: hexColor,
  fg: hexColor,
  border: hexColor,
  muted: hexColor,
  danger: hexColor,
  radius: cssSize,
});

export type ThemeUpsertInput = z.infer<typeof themeUpsertSchema>;
