import type { ReactNode } from 'react';

// Presentational wrapper for one setting group inside a domain page (§7: 6
// domains, each composed of cards). Server-safe (no hooks): the domain page
// passes the already-translated title. Each child client keeps its own
// description (`.ss-desc`) and Save button (`ActionBar`).
interface SettingsCardProps {
  title: string;
  icon?: string;
  children: ReactNode;
}

export function SettingsCard({ title, icon, children }: SettingsCardProps) {
  return (
    <section className="ss-settings-card">
      <header className="ss-settings-card__head">
        {icon ? <i className={`pi ${icon}`} aria-hidden="true" /> : null}
        <h2>{title}</h2>
      </header>
      <div className="ss-settings-card__body">{children}</div>
    </section>
  );
}
