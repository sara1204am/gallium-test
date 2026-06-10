// Tabs — underline-style tab strip (`.tabs`, spec §3.4). Active tab shows the
// 2px sliding underline; optional per-tab icon and count chip.
import { Icon } from './Icon';

export interface TabItem {
  key: string;
  label: React.ReactNode;
  icon?: string;
  count?: number;
}

export interface TabsProps {
  tabs: TabItem[];
  active: string;
  onChange: (key: string) => void;
}

export function Tabs({ tabs, active, onChange }: TabsProps) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          className={`tab ${active === t.key ? 'active' : ''}`.trim()}
          onClick={() => onChange(t.key)}
        >
          {t.icon ? <Icon name={t.icon} size={16} /> : null}
          {t.label}
          {t.count != null ? <span className="count">{t.count}</span> : null}
          {active === t.key ? <span className="underline" /> : null}
        </button>
      ))}
    </div>
  );
}
