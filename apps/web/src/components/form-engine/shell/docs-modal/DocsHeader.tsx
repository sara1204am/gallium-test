'use client';

// Form Engine — DocsModal hero header.

import { Button } from 'primereact/button';

interface DocsHeaderProps {
  icon: string;
  title: string;
  subtitle: string;
  onClose: () => void;
}

export function DocsHeader({ icon, title, subtitle, onClose }: DocsHeaderProps) {
  return (
    <header className="fe-docs-modal-hero">
      <div className="fe-docs-modal-hero-inner">
        <span className="fe-docs-modal-hero-icon" aria-hidden>
          <i className={icon} />
        </span>
        <div className="fe-docs-modal-hero-text">
          <h2 className="fe-docs-modal-hero-title">{title}</h2>
          <p className="fe-docs-modal-hero-subtitle">{subtitle}</p>
        </div>
      </div>
      <Button
        type="button"
        text
        rounded
        icon="pi pi-times"
        className="fe-docs-modal-hero-close"
        aria-label="Close"
        onClick={onClose}
      />
    </header>
  );
}
