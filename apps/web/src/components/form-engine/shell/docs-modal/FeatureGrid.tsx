'use client';

// Form Engine — DocsModal feature grid.

interface FeatureItemProps {
  icon: string;
  name: string;
  desc: string;
}

export function FeatureGrid({ items }: { items: FeatureItemProps[] }) {
  return (
    <div className="fe-docs-feature-grid">
      {items.map((item) => (
        <div className="fe-docs-feature-item" key={item.name}>
          <span className="fe-docs-feature-icon" aria-hidden>
            <i className={item.icon} />
          </span>
          <div className="fe-docs-feature-text">
            <span className="fe-docs-feature-name">{item.name}</span>
            <span className="fe-docs-feature-desc">{item.desc}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
