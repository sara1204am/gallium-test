'use client';

// Form Engine — DocsModal field-type card.

interface TypeCardProps {
  icon: string;
  title: string;
  items: Array<{ name: string; desc: string; icon: string }>;
}

export function TypeCard({ icon, title, items }: TypeCardProps) {
  return (
    <div className="fe-docs-type-card">
      <header className="fe-docs-type-card-header">
        <span className="fe-docs-type-card-icon" aria-hidden>
          <i className={icon} />
        </span>
        <span className="fe-docs-type-card-title">{title}</span>
      </header>
      <ul className="fe-docs-type-list">
        {items.map((item) => (
          <li className="fe-docs-type-item" key={item.name}>
            <span className="fe-docs-type-item-icon" aria-hidden>
              <i className={item.icon} />
            </span>
            <span className="fe-docs-type-item-text">
              <span className="fe-docs-type-item-name">{item.name}</span>
              <span className="fe-docs-type-item-desc">{item.desc}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
