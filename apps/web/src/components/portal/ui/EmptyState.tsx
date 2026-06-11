// EmptyState — `.empty` block (spec §3.4): a soft-primary icon tile, title,
// optional description, and an optional CTA. No hand-drawn art (icon only).
import { Icon } from './Icon';

export interface EmptyStateProps {
  icon?: string;
  title: React.ReactNode;
  desc?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyState({ icon = 'inbox', title, desc, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <div className="ill">
        <Icon name={icon} size={34} />
      </div>
      <h3>{title}</h3>
      {desc ? <p>{desc}</p> : null}
      {action ? <div style={{ marginTop: 14 }}>{action}</div> : null}
    </div>
  );
}
