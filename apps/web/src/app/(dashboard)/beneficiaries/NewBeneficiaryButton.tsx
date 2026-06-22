'use client';

// Header "Add beneficiary" button. Lives in the server-rendered page header but
// must open the create modal that is owned by `BeneficiaryListClient` (a sibling
// client subtree). It coordinates via a window event — the same decoupled pattern
// used elsewhere (e.g. `commandpalette:open`, `ga10:beneficiary-updated`).
export const BENEFICIARY_CREATE_EVENT = 'ga10:beneficiary-create';

export function NewBeneficiaryButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      style={addBtnStyle}
      onClick={() => window.dispatchEvent(new CustomEvent(BENEFICIARY_CREATE_EVENT))}
    >
      {label}
    </button>
  );
}

const addBtnStyle: React.CSSProperties = {
  background: 'var(--color-primary)',
  color: 'var(--color-primary-fg)',
  border: 'none',
  borderRadius: 'var(--radius)',
  padding: '8px 14px',
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
};
