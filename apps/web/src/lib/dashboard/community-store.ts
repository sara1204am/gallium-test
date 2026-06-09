'use client';

// Dashboard Builder — Community shared-widget store.
//
// A localStorage-backed store (key `gallium.community.v1`) that simulates
// widgets shared across an org. Ported from the prototype `ai.jsx` Community
// object: `loadCommunity()` seeds the 4 prototype widgets on first read,
// `shareWidget()` prepends a freshly-shared widget, and `incrementUses()` bumps
// a widget's usage count. Every accessor is SSR-guarded (no-op / seed-only when
// `window` is undefined) so it is safe to import from client components that may
// render on the server first.

import type { AiWidgetSpec } from '@ga10/shared';

/** localStorage key — must match the prototype so seeds line up. */
const CKEY = 'gallium.community.v1';

/**
 * A community-shared widget entry. The canonical shape lives here (the store
 * owns persistence); `AddWidgetModal` imports this type for its props.
 */
export interface CommunityWidget {
  id: string;
  name: string;
  author: string;
  /** Tone used for the author chip. */
  authorTone: string;
  /** Usage count across the team. */
  uses: number;
  /** Relative "shared X ago" string. */
  ago: string;
  /** The AI spec the community widget renders from. */
  spec: AiWidgetSpec;
}

/** The 4 prototype seed widgets (verbatim from `ai.jsx` `seedCommunity`). */
function seedCommunity(): CommunityWidget[] {
  return [
    {
      id: 'c_overdue',
      name: 'Overdue forms by office',
      author: 'North team',
      authorTone: 'amber',
      uses: 23,
      ago: 'shared 2 weeks ago',
      spec: {
        title: 'Overdue forms by office',
        viz: 'bar',
        icon: 'pi-exclamation-triangle',
        tone: 'amber',
        labels: ['HQ', 'North', 'South'],
        values: [4, 9, 6],
      },
    },
    {
      id: 'c_uploads',
      name: 'Document uploads · last 7 days',
      author: 'J. Pérez',
      authorTone: 'violet',
      uses: 41,
      ago: 'shared 3 weeks ago',
      spec: {
        title: 'Document uploads · last 7 days',
        viz: 'line',
        icon: 'pi-folder',
        tone: 'violet',
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        values: [18, 24, 21, 31, 39, 12, 8],
      },
    },
    {
      id: 'c_followup',
      name: 'Beneficiaries needing follow-up',
      author: 'Sofia R.',
      authorTone: 'blue',
      uses: 12,
      ago: 'shared 1 month ago',
      spec: {
        title: 'Beneficiaries needing follow-up',
        viz: 'list',
        icon: 'pi-user-plus',
        tone: 'blue',
        rows: [
          { title: "Liam O'Connor", sub: 'BNF-10421 · North', meta: '5 days', pill: 'pending', icon: 'pi-user', tone: 'blue' },
          { title: 'Ahmed Khalil', sub: 'BNF-10427 · HQ', meta: 'today', pill: 'review', icon: 'pi-user', tone: 'blue' },
          { title: 'Noah Schmidt', sub: 'BNF-10417 · South', meta: '2 days', pill: 'pending', icon: 'pi-user', tone: 'blue' },
          { title: 'Fatima Bensaid', sub: 'BNF-10419 · HQ', meta: 'overdue', pill: 'overdue', icon: 'pi-user', tone: 'blue' },
        ],
      },
    },
    {
      id: 'c_resolution',
      name: 'Avg. case resolution time',
      author: 'Admin Local',
      authorTone: 'green',
      uses: 8,
      ago: 'shared 1 month ago',
      spec: {
        title: 'Avg. case resolution time',
        subtitle: 'Across all offices',
        viz: 'metric',
        icon: 'pi-clock',
        tone: 'green',
        value: '6.4 days',
        trend: -11,
        spark: [9, 8.5, 8.1, 7.6, 7.2, 7, 6.7, 6.4],
      },
    },
  ];
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function persist(list: CommunityWidget[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CKEY, JSON.stringify(list));
  } catch {
    /* storage full / unavailable — ignore */
  }
}

/**
 * Load the community catalog, seeding the 4 prototype widgets on first read.
 * Returns the seed (without persisting) when running on the server.
 */
export function loadCommunity(): CommunityWidget[] {
  if (!isBrowser()) return seedCommunity();
  try {
    const raw = window.localStorage.getItem(CKEY);
    if (raw) return JSON.parse(raw) as CommunityWidget[];
  } catch {
    /* corrupt JSON — fall through to a fresh seed */
  }
  const seed = seedCommunity();
  persist(seed);
  return seed;
}

/**
 * Publish a newly-created widget to the catalog (prepended), returning the new
 * entry. Persists the updated list and returns the next full catalog via the
 * returned entry's presence — callers refresh state from `loadCommunity()`.
 */
export function shareWidget(spec: AiWidgetSpec, author: string): CommunityWidget {
  const entry: CommunityWidget = {
    id: `c_${Math.random().toString(36).slice(2, 8)}`,
    name: spec.title,
    author,
    authorTone: spec.tone ?? 'blue',
    uses: 1,
    ago: 'shared just now',
    spec,
  };
  const next = [entry, ...loadCommunity()];
  persist(next);
  return entry;
}

/** Bump a community widget's usage count and persist. Returns the updated list. */
export function incrementUses(id: string): CommunityWidget[] {
  const next = loadCommunity().map((c) =>
    c.id === id ? { ...c, uses: (c.uses ?? 0) + 1 } : c,
  );
  persist(next);
  return next;
}
