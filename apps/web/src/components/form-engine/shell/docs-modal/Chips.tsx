'use client';

// Form Engine — DocsModal inline chip row.

export function Chips({ items }: { items: string[] }) {
  return (
    <div className="fe-docs-chip-row">
      {items.map((item) => (
        <code className="fe-docs-chip" key={item}>
          {item}
        </code>
      ))}
    </div>
  );
}
