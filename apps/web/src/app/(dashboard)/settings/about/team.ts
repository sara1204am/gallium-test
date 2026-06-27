// Platform team roster shown on the About page, grouped into Core / Dev / QA.
//
// ─────────────────────────────────────────────────────────────────────────────
//  EDIT ME — this is the single source of truth for the team section.
//  Replace the entries below with the real roster: set each member's `group`
//  (core | dev | qa), a human `role` label, and optional `github` / `email`.
//  Group titles are translated (about.team.groups.*) — do NOT put them here.
// ─────────────────────────────────────────────────────────────────────────────

export type TeamGroup = 'core' | 'dev' | 'qa';

/** Fixed display order of the groups on the page. */
export const TEAM_GROUP_ORDER: readonly TeamGroup[] = ['core', 'dev', 'qa'] as const;

export interface TeamMember {
  /** Full name, shown as-is (not translated). */
  name: string;
  /** Free-text role label, e.g. "Tech Lead", "Frontend Developer", "QA Engineer". */
  role: string;
  group: TeamGroup;
  /** Optional avatar image URL; falls back to initials when absent. */
  avatarUrl?: string;
  /** Optional GitHub handle (without the leading @). */
  github?: string;
  /** Optional contact email. */
  email?: string;
}

// Seeded with the current contributors. Edit names/roles/groups freely; the
// "Dev"/"QA" entries below are sample placeholders to fill in.
export const TEAM: readonly TeamMember[] = [
  { name: 'Abel Gallo Ruiz', role: 'Tech Lead', group: 'core', github: 'abelgalloruiz' },
  { name: 'Sara', role: 'Software Developer', group: 'core', github: 'sara1204am' },
  { name: 'Denis', role: 'Software Developer', group: 'core' },
  { name: 'John Doe', role: 'Software Developer', group: 'dev' },
  { name: 'QA Engineer', role: 'Quality Assurance', group: 'qa' },
] as const;
