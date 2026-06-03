'use client';

const ICONS: Record<string, string> = {
  PENDING: 'pi-clock',
  QUEUED: 'pi-hourglass',
  DETECTING: 'pi-search',
  REDACTING: 'pi-eraser',
  DONE: 'pi-check',
  FAILED: 'pi-times',
};

export function StatusBadge({ status }: { status: string }): React.JSX.Element {
  const icon = ICONS[status] ?? 'pi-hourglass';
  const spin = status === 'DETECTING' || status === 'REDACTING';
  return (
    <span className={`badge st-${status.toLowerCase()}`}>
      <i className={`pi ${icon}${spin ? ' pi-spin' : ''}`} />
      {status}
    </span>
  );
}
