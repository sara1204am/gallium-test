import { SettingsCrumb } from './SettingsCrumb';
import { SettingsTabs } from './SettingsTabs';

/**
 * Shared page header for every settings sub-page: breadcrumb, title, optional
 * subtitle, then the horizontal section tabs (Profile / Security / Bug reports).
 */
export function SettingsHeader({
  rootLabel,
  title,
  subtitle,
}: {
  rootLabel: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <SettingsCrumb rootLabel={rootLabel} current={title} />
        <h1 className="m-0 text-[22px] font-semibold text-[var(--color-fg)]">{title}</h1>
        {subtitle && <p className="m-0 text-sm text-[var(--color-muted)]">{subtitle}</p>}
      </div>
      <SettingsTabs />
    </header>
  );
}
