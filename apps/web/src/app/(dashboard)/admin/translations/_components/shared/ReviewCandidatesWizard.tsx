'use client';

/**
 * 3-step wizard that consumes a `detect-shared` batch (AI-generated shared
 * translation candidates) and applies the user's decisions to the existing
 * SharedGroup APIs.
 *
 * Step 1 — Review candidates split into "Near-identical text" and
 *          "Semantically similar". User checks which ones to act on.
 * Step 2 — For each checked candidate, pick (or create) a target SharedGroup
 *          and confirm member keys.
 * Step 3 — Confirmation summary + Apply. Calls
 *          `POST /api/translations/shared/groups/[id]/keys` per assignment.
 *
 * Opened by `useAIJobsTracker` once the detect-shared job flips to
 * `completed` and reports a `batchId`. Closing or finishing clears the
 * upstream state in `TranslationsClient`.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Checkbox } from 'primereact/checkbox';
import {
  AIConfigurationError,
  aiGetSharedCandidates,
  assignKeysToGroup,
  createGroup,
  listKeys,
  listSharedGroups,
  type AISharedCandidates,
  type SharedGroupRow,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn, Icon, StepDots } from '../ui';

export interface ReviewCandidatesWizardProps {
  /** When non-null the dialog is open. */
  batchId: string | null;
  onClose: () => void;
  /** Fired after Apply completes so the parent can refresh tables. */
  onApplied: () => void;
}

interface CandidateRow {
  /** Unique row id (composite of section + index). */
  id: string;
  section: 'near' | 'semantic';
  representative: string;
  keyPaths: string[];
  confidence: number;
}

interface AssignmentChoice {
  /** Existing group id, or `null` if the user wants to create a new one. */
  groupId: string | null;
  newName: string;
  /** keyPaths the user wants to include in the assignment (subset of candidate). */
  includedKeyPaths: string[];
}

const SECTION_LABELS = {
  near: 'Near-identical text',
  semantic: 'Semantically similar (different wording)',
} as const;

export function ReviewCandidatesWizard({
  batchId,
  onClose,
  onApplied,
}: ReviewCandidatesWizardProps) {
  const toastRef = useTranslationsToast();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [data, setData] = useState<AISharedCandidates | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [choices, setChoices] = useState<Record<string, AssignmentChoice>>({});
  const [groups, setGroups] = useState<SharedGroupRow[]>([]);
  /** Map keyPath → id so Apply can call `assignKeysToGroup(id, keyIds[])`. */
  const [keyIdByPath, setKeyIdByPath] = useState<Record<string, string>>({});

  // Hydrate the batch + side data when opened.
  useEffect(() => {
    if (!batchId) {
      setStep(0);
      setData(null);
      setChecked({});
      setChoices({});
      setError(null);
      return;
    }
    setLoading(true);
    void Promise.all([
      aiGetSharedCandidates(batchId).catch((e: unknown) => {
        if (e instanceof AIConfigurationError) {
          throw new Error('AI not configured (set AI_KEY)');
        }
        throw e;
      }),
      listSharedGroups(),
      listKeys({ pageSize: 200 }),
    ])
      .then(([candidatesRes, groupsRes, keysRes]) => {
        setData(candidatesRes);
        setGroups(groupsRes.groups);
        const m: Record<string, string> = {};
        for (const k of keysRes.keys) m[k.keyPath] = k.id;
        setKeyIdByPath(m);
        // Pre-select all candidates (review-first UX).
        const sel: Record<string, boolean> = {};
        for (let i = 0; i < candidatesRes.nearIdentical.length; i += 1) {
          sel[`near-${i}`] = true;
        }
        for (let i = 0; i < candidatesRes.semantic.length; i += 1) {
          sel[`semantic-${i}`] = true;
        }
        setChecked(sel);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load candidates');
      })
      .finally(() => setLoading(false));
  }, [batchId]);

  const rows: CandidateRow[] = useMemo(() => {
    if (!data) return [];
    const out: CandidateRow[] = [];
    for (const [i, c] of data.nearIdentical.entries()) {
      out.push({
        id: `near-${i}`,
        section: 'near',
        representative: c.value,
        keyPaths: c.keyPaths,
        confidence: c.confidence,
      });
    }
    for (const [i, c] of data.semantic.entries()) {
      out.push({
        id: `semantic-${i}`,
        section: 'semantic',
        representative: c.representative,
        keyPaths: c.keyPaths,
        confidence: c.confidence,
      });
    }
    return out;
  }, [data]);

  const selectedRows = useMemo(() => rows.filter((r) => checked[r.id]), [rows, checked]);

  // Initialize a default choice for each newly-selected row when entering step 2.
  useEffect(() => {
    setChoices((prev) => {
      const next = { ...prev };
      for (const r of selectedRows) {
        if (!next[r.id]) {
          next[r.id] = {
            groupId: null,
            newName: r.representative.slice(0, 40),
            includedKeyPaths: r.keyPaths,
          };
        }
      }
      return next;
    });
  }, [selectedRows]);

  const handleApply = async () => {
    if (selectedRows.length === 0) {
      onClose();
      return;
    }
    setApplying(true);
    try {
      let totalAssigned = 0;
      let groupsCreated = 0;
      for (const row of selectedRows) {
        const c = choices[row.id];
        if (!c) continue;
        let targetId = c.groupId;
        if (!targetId) {
          const created = await createGroup({
            name: c.newName || row.representative.slice(0, 40),
            description: `Auto-grouped from AI shared-detect (${row.section})`,
          });
          targetId = created.id;
          groupsCreated += 1;
        }
        const keyIds = c.includedKeyPaths
          .map((p) => keyIdByPath[p])
          .filter((id): id is string => Boolean(id));
        if (keyIds.length === 0) continue;
        await assignKeysToGroup(targetId, keyIds);
        totalAssigned += keyIds.length;
      }
      toastRef.current?.show({
        severity: 'success',
        summary: 'Shared groups updated',
        detail: `${totalAssigned} key${totalAssigned === 1 ? '' : 's'} assigned across ${
          groupsCreated > 0 ? `${groupsCreated} new + ` : ''
        }${selectedRows.length} group${selectedRows.length === 1 ? '' : 's'}.`,
        life: 4000,
      });
      onApplied();
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Apply failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <AppDialog
      header="Review shared-translation candidates"
      visible={Boolean(batchId)}
      onHide={onClose}
      style={{ width: 700, maxWidth: '95vw' }}
      modal
      dismissableMask
    >
      <StepDots total={3} current={step} />
      {loading && (
        <div style={{ padding: 24, color: 'var(--tm-text-3)' }}>Loading candidates…</div>
      )}
      {error && !loading && (
        <div
          style={{
            padding: '12px 14px',
            marginTop: 16,
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#b45309',
            borderRadius: 6,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
      {!loading && !error && data && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {step === 0 && (
            <Step1Review
              rows={rows}
              checked={checked}
              setChecked={setChecked}
            />
          )}
          {step === 1 && (
            <Step2Choose
              selected={selectedRows}
              choices={choices}
              setChoices={setChoices}
              groups={groups}
              keyIdByPath={keyIdByPath}
            />
          )}
          {step === 2 && (
            <Step3Confirm selected={selectedRows} choices={choices} groups={groups} />
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <Btn
              variant="ghost"
              onClick={() => {
                if (step === 0) onClose();
                else setStep((s) => (s - 1) as 0 | 1 | 2);
              }}
            >
              {step === 0 ? 'Cancel' : 'Back'}
            </Btn>
            {step < 2 ? (
              <Btn
                variant="primary"
                onClick={() => setStep((s) => (s + 1) as 0 | 1 | 2)}
                disabled={selectedRows.length === 0}
              >
                Next
              </Btn>
            ) : (
              <Btn
                variant="primary"
                loading={applying}
                onClick={() => void handleApply()}
                disabled={selectedRows.length === 0}
              >
                Apply {selectedRows.length} group{selectedRows.length === 1 ? '' : 's'}
              </Btn>
            )}
          </div>
        </div>
      )}
    </AppDialog>
  );
}

// ─── Step 1 ────────────────────────────────────────────────────────────────────

interface Step1Props {
  rows: CandidateRow[];
  checked: Record<string, boolean>;
  setChecked: (next: Record<string, boolean>) => void;
}

function Step1Review({ rows, checked, setChecked }: Step1Props) {
  if (rows.length === 0) {
    return (
      <div
        style={{
          padding: 18,
          color: 'var(--tm-text-3)',
          textAlign: 'center',
          fontSize: 13,
          background: '#fafbfd',
          borderRadius: 8,
        }}
      >
        The AI didn&apos;t detect any shared-translation candidates.
      </div>
    );
  }
  const near = rows.filter((r) => r.section === 'near');
  const semantic = rows.filter((r) => r.section === 'semantic');
  return (
    <>
      <CandidateSection
        title={SECTION_LABELS.near}
        accent="#1d4ed8"
        rows={near}
        checked={checked}
        onToggle={(id, v) => setChecked({ ...checked, [id]: v })}
      />
      <CandidateSection
        title={SECTION_LABELS.semantic}
        accent="#7c3aed"
        rows={semantic}
        checked={checked}
        onToggle={(id, v) => setChecked({ ...checked, [id]: v })}
      />
    </>
  );
}

interface CandidateSectionProps {
  title: string;
  accent: string;
  rows: CandidateRow[];
  checked: Record<string, boolean>;
  onToggle: (id: string, v: boolean) => void;
}

function CandidateSection({ title, accent, rows, checked, onToggle }: CandidateSectionProps) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ border: '1px solid var(--tm-border)', borderRadius: 8, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%',
          background: '#fafbfd',
          border: 'none',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          fontFamily: 'var(--tm-font)',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: accent, fontWeight: 600, fontSize: 13 }}>
          <Icon name="layers" size={13} color={accent} />
          {title}
          <span style={{ color: 'var(--tm-text-3)', fontWeight: 500 }}>({rows.length})</span>
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={12} color="var(--tm-text-3)" />
      </button>
      {open && rows.length === 0 && (
        <div style={{ padding: 12, fontSize: 12, color: 'var(--tm-text-3)' }}>None.</div>
      )}
      {open && rows.length > 0 && (
        <div style={{ maxHeight: 240, overflowY: 'auto' }}>
          {rows.map((r) => (
            <label
              key={r.id}
              style={{
                display: 'flex',
                gap: 10,
                padding: '8px 14px',
                borderTop: '1px solid var(--tm-border-light)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <Checkbox
                checked={Boolean(checked[r.id])}
                onChange={(e) => onToggle(r.id, Boolean(e.checked))}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'var(--tm-text)', fontWeight: 500 }}>{r.representative}</div>
                <div style={{ color: 'var(--tm-text-3)', marginTop: 2, fontFamily: 'var(--tm-mono)' }}>
                  {r.keyPaths.join(' · ')}
                </div>
              </div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: 99,
                  background: 'var(--tm-ai-light)',
                  color: 'var(--tm-ai)',
                  alignSelf: 'flex-start',
                }}
              >
                {Math.round(r.confidence * 100)}%
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Step 2 ────────────────────────────────────────────────────────────────────

interface Step2Props {
  selected: CandidateRow[];
  choices: Record<string, AssignmentChoice>;
  setChoices: React.Dispatch<React.SetStateAction<Record<string, AssignmentChoice>>>;
  groups: SharedGroupRow[];
  keyIdByPath: Record<string, string>;
}

function Step2Choose({ selected, choices, setChoices, groups, keyIdByPath }: Step2Props) {
  const groupOptions = useMemo(
    () => [
      { label: '+ Create new group', value: '__new__' },
      ...groups.map((g) => ({ label: `${g.name} (${g.keyCount})`, value: g.id })),
    ],
    [groups],
  );
  return (
    <>
      {selected.map((r) => {
        const c = choices[r.id];
        if (!c) return null;
        const selectionValue = c.groupId ?? '__new__';
        return (
          <div
            key={r.id}
            style={{
              border: '1px solid var(--tm-border)',
              borderRadius: 8,
              padding: 12,
              background: '#fff',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--tm-text-2)', marginBottom: 6 }}>
              <strong>{r.representative}</strong>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Dropdown
                value={selectionValue}
                options={groupOptions}
                onChange={(e) =>
                  setChoices((prev) => ({
                    ...prev,
                    [r.id]: {
                      ...c,
                      groupId: e.value === '__new__' ? null : (e.value as string),
                    },
                  }))
                }
                style={{ width: '100%' }}
              />
              {selectionValue === '__new__' && (
                <InputText
                  value={c.newName}
                  placeholder="New group name"
                  onChange={(e) =>
                    setChoices((prev) => ({
                      ...prev,
                      [r.id]: { ...c, newName: e.target.value },
                    }))
                  }
                />
              )}
              <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 2 }}>
                Member keys
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {r.keyPaths.map((p) => {
                  const has = keyIdByPath[p];
                  return (
                    <label
                      key={p}
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        fontSize: 12,
                        color: has ? 'var(--tm-text-2)' : 'var(--tm-text-3)',
                        fontFamily: 'var(--tm-mono)',
                      }}
                    >
                      <Checkbox
                        checked={c.includedKeyPaths.includes(p)}
                        disabled={!has}
                        onChange={(e) => {
                          setChoices((prev) => {
                            const cur = prev[r.id];
                            if (!cur) return prev;
                            const nextIncluded = e.checked
                              ? [...cur.includedKeyPaths.filter((x) => x !== p), p]
                              : cur.includedKeyPaths.filter((x) => x !== p);
                            return { ...prev, [r.id]: { ...cur, includedKeyPaths: nextIncluded } };
                          });
                        }}
                      />
                      {p}
                      {!has && (
                        <span style={{ fontSize: 10, color: '#b45309', fontFamily: 'var(--tm-font)' }}>
                          (not found locally)
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

// ─── Step 3 ────────────────────────────────────────────────────────────────────

interface Step3Props {
  selected: CandidateRow[];
  choices: Record<string, AssignmentChoice>;
  groups: SharedGroupRow[];
}

function Step3Confirm({ selected, choices, groups }: Step3Props) {
  return (
    <div
      style={{
        border: '1px solid var(--tm-border)',
        borderRadius: 8,
        padding: 14,
        background: '#fafbfd',
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text-2)', marginBottom: 10 }}>
        Summary
      </div>
      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {selected.map((r) => {
          const c = choices[r.id];
          if (!c) return null;
          const target = c.groupId
            ? groups.find((g) => g.id === c.groupId)?.name ?? c.groupId
            : `(new) ${c.newName || r.representative.slice(0, 40)}`;
          return (
            <li key={r.id} style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>
              Assign <strong>{c.includedKeyPaths.length}</strong> key
              {c.includedKeyPaths.length === 1 ? '' : 's'} → <strong>{target}</strong>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
