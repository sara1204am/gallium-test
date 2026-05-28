'use client';

import type { ReactNode } from 'react';

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="ss-field-label">{children}</span>;
}
