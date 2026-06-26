// Client-side element diff between two canvas states, used by the AI proposal
// preview to highlight WHAT a copilot edit changes (added / removed / modified
// element ids). AiChange[] from the server describes change kinds but carries no
// element ids, so we derive them structurally from the before/after canvases.
import type { CanvasState, CanvasElement } from '@ga10/shared';

export interface CanvasElementDiff {
  /** Ids present only in the proposed (after) canvas. */
  added: string[];
  /** Ids present only in the current (before) canvas. */
  removed: string[];
  /** Ids in both but whose serialized element differs. */
  modified: string[];
}

// Flatten every element across pages + header/footer into an id→element map.
// Element ids are unique per canvas, so a flat map is enough for the diff.
function collectElements(state: CanvasState): Map<string, CanvasElement> {
  const map = new Map<string, CanvasElement>();
  for (const page of state.pages) {
    for (const el of page.elements) map.set(el.id, el);
  }
  for (const el of state.header?.elements ?? []) map.set(el.id, el);
  for (const el of state.footer?.elements ?? []) map.set(el.id, el);
  return map;
}

/**
 * Diff element ids between the current canvas (`before`) and a proposed one
 * (`after`). `modified` compares by deep value (stable JSON), so a move, resize,
 * recolor or prop change all register without needing the server's change list.
 */
export function diffCanvasElementIds(before: CanvasState, after: CanvasState): CanvasElementDiff {
  const a = collectElements(before);
  const b = collectElements(after);
  const added: string[] = [];
  const removed: string[] = [];
  const modified: string[] = [];

  for (const [id, el] of b) {
    const prev = a.get(id);
    if (!prev) added.push(id);
    else if (JSON.stringify(prev) !== JSON.stringify(el)) modified.push(id);
  }
  for (const id of a.keys()) {
    if (!b.has(id)) removed.push(id);
  }
  return { added, removed, modified };
}
