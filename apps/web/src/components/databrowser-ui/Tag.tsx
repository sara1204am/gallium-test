import type { ReactNode } from 'react';

// Tag — pill label with an optional leading status dot. Reproduces the
// prototype's `.g-tag` markup. Tones map onto the shared gallium.css tone
// classes; `success`/`danger` alias `notification`/`error`.
export type TagTone =
  | 'message'
  | 'notification'
  | 'success'
  | 'warning'
  | 'error'
  | 'danger'
  | 'outline'
  | 'code';

const TONE_CLASS: Record<TagTone, string> = {
  message: 'g-tag-message',
  notification: 'g-tag-notification',
  success: 'g-tag-notification',
  warning: 'g-tag-warning',
  error: 'g-tag-error',
  danger: 'g-tag-error',
  outline: 'g-tag-outline',
  code: 'g-tag-code',
};

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
  dot?: boolean;
  dotColor?: string;
  className?: string;
  title?: string;
}

export function Tag({ tone = 'outline', children, dot = false, dotColor, className = '', title }: TagProps) {
  return (
    <span className={`g-tag ${TONE_CLASS[tone]} ${className}`.trim()} title={title}>
      {dot && <i className="g-tag-dot" style={dotColor ? { background: dotColor } : undefined} />}
      {children}
    </span>
  );
}
