'use client';
import { useReducer, useMemo } from 'react';
const uuid = () => crypto.randomUUID();
import type {
  CanvasState,
  CanvasPage,
  CanvasElement,
  CanvasZone,
  PageSize,
  PageOrientation,
} from '@ga10/shared';
import { hasSignatureField } from '@ga10/shared';

// ─── Config types (UI-only, not persisted) ────────────────────────────────────

export interface GridConfig {
  size: number;
  visible: boolean;
  snap: boolean;
}

export interface RulerConfig {
  visible: boolean;
  unit: 'pt' | 'mm' | 'cm' | 'in';
}

// ─── History ──────────────────────────────────────────────────────────────────

const MAX_HISTORY = 50;

interface HistoryState {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
}

interface ReducerState extends HistoryState {
  clipboard: CanvasElement[] | null;
  gridConfig: GridConfig;
  rulerConfig: RulerConfig;
  activeZone: 'page' | 'header' | 'footer';
}

// ─── Actions ──────────────────────────────────────────────────────────────────

export type CanvasAction =
  | { type: 'ADD_ELEMENT'; pageId: string; element: CanvasElement; center?: boolean }
  | { type: 'UPDATE_ELEMENT'; pageId: string; elementId: string; patch: Partial<CanvasElement> }
  | { type: 'DELETE_ELEMENT'; pageId: string; elementIds: string[] }
  | { type: 'MOVE_ELEMENT'; pageId: string; elementId: string; x: number; y: number }
  | { type: 'RESIZE_ELEMENT'; pageId: string; elementId: string; x: number; y: number; w: number; h: number }
  | { type: 'DUPLICATE_ELEMENT'; pageId: string; elementId: string }
  | { type: 'GROUP_ELEMENTS'; pageId: string; elementIds: string[] }
  | { type: 'UNGROUP_ELEMENTS'; pageId: string; groupId: string }
  | { type: 'LOCK_ELEMENT'; pageId: string; elementId: string }
  | { type: 'UNLOCK_ELEMENT'; pageId: string; elementId: string }
  | { type: 'CHANGE_Z_ORDER'; pageId: string; elementId: string; direction: 'bring-forward' | 'send-backward' | 'bring-to-front' | 'send-to-back' }
  | { type: 'REORDER_ELEMENT'; pageId: string; elementId: string; toIndex: number }
  | { type: 'ALIGN_ELEMENTS'; pageId: string; elementIds: string[]; alignment: 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v' }
  | { type: 'DISTRIBUTE_ELEMENTS'; pageId: string; elementIds: string[]; direction: 'horizontal' | 'vertical' }
  | { type: 'PASTE_ELEMENTS'; pageId: string }
  | { type: 'SET_SELECTION'; elementIds: string[] }
  | { type: 'SELECT_ALL'; pageId: string }
  | { type: 'SET_BOUNDING_BOX_SELECTION'; pageId: string; x: number; y: number; w: number; h: number }
  | { type: 'SET_PAGE_SIZE'; pageId: string; size: PageSize }
  | { type: 'SET_ORIENTATION'; pageId: string; orientation: PageOrientation }
  | { type: 'SET_PAGE_MARGINS'; pageId: string; margins: Partial<{ top: number; right: number; bottom: number; left: number }> }
  | { type: 'ADD_PAGE'; page?: Partial<CanvasPage> }
  | { type: 'DELETE_PAGE'; pageId: string }
  | { type: 'DUPLICATE_PAGE'; pageId: string }
  | { type: 'SELECT_PAGE'; pageId: string }
  | { type: 'REPLACE_CANVAS'; canvas: CanvasState }
  | { type: 'APPLY_HEADER_FOOTER_PRESET'; header: CanvasZone; footer: CanvasZone }
  | { type: 'CLEAR_HEADER_FOOTER' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  // UI-only (no history)
  | { type: 'COPY_SELECTION' }
  | { type: 'SET_GRID_CONFIG'; config: Partial<GridConfig> }
  | { type: 'SET_RULER_CONFIG'; config: Partial<RulerConfig> }
  | { type: 'SET_ZONE'; zone: 'header' | 'footer'; enabled?: boolean; height?: number }
  | { type: 'SET_ACTIVE_ZONE'; zone: 'page' | 'header' | 'footer' };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pushHistory(state: ReducerState, next: CanvasState): ReducerState {
  const past = [...state.past, state.present];
  if (past.length > MAX_HISTORY) past.shift();
  return { ...state, past, present: next, future: [] };
}

function mapPage(
  state: CanvasState,
  pageId: string,
  fn: (page: CanvasPage) => CanvasPage,
): CanvasState {
  return { ...state, pages: state.pages.map((p) => (p.id === pageId ? fn(p) : p)) };
}

function mapElements(
  state: CanvasState,
  pageId: string,
  fn: (elements: CanvasElement[]) => CanvasElement[],
): CanvasState {
  return mapPage(state, pageId, (p) => ({ ...p, elements: fn(p.elements) }));
}

function getBoundingBox(elements: CanvasElement[]): { x: number; y: number; w: number; h: number } | null {
  if (!elements.length) return null;
  const minX = Math.min(...elements.map((e) => e.x));
  const minY = Math.min(...elements.map((e) => e.y));
  const maxX = Math.max(...elements.map((e) => e.x + e.w));
  const maxY = Math.max(...elements.map((e) => e.y + e.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// '__header__' / '__footer__' are virtual pageIds that route to zone element lists
function zoneFromPageId(pageId: string): 'header' | 'footer' | null {
  if (pageId === '__header__') return 'header';
  if (pageId === '__footer__') return 'footer';
  return null;
}

function mapZoneElements(
  state: CanvasState,
  zone: 'header' | 'footer',
  fn: (elements: CanvasElement[]) => CanvasElement[],
): CanvasState {
  const current: CanvasZone = state[zone] ?? { enabled: true, height: 40, elements: [] };
  // Any manual element edit makes the zone "custom" — drop the preset marker so the
  // UI knows to confirm before a preset overwrites it.
  const { presetId: _dropped, ...rest } = current;
  return { ...state, [zone]: { ...rest, elements: fn(current.elements) } };
}

// Read the element list a (virtual) pageId denotes — a real page OR a
// header/footer zone — so multi-element editor ops work in zones too (C-11).
function elementsForPageId(state: CanvasState, pageId: string): CanvasElement[] | null {
  const zone = zoneFromPageId(pageId);
  if (zone) return state[zone]?.elements ?? null;
  return state.pages.find((p) => p.id === pageId)?.elements ?? null;
}

// Write an element-list transform to the page OR zone the pageId denotes (C-11).
function mapElementsAny(
  state: CanvasState,
  pageId: string,
  fn: (elements: CanvasElement[]) => CanvasElement[],
): CanvasState {
  const zone = zoneFromPageId(pageId);
  return zone ? mapZoneElements(state, zone, fn) : mapElements(state, pageId, fn);
}

const PAGE_SIZES_PT: Record<string, [number, number]> = {
  A4: [595, 842], A3: [842, 1191], A5: [420, 595],
  Letter: [612, 792], Legal: [612, 1008],
};

function getPagePrintArea(page: CanvasPage): { x: number; y: number; w: number; h: number } {
  const [pw = 595, ph = 842] = PAGE_SIZES_PT[page.size] ?? [595, 842];
  const [width, height] = page.orientation === 'landscape' ? [ph, pw] : [pw, ph];
  const m = page.margins;
  return { x: m.left, y: m.top, w: width - m.left - m.right, h: height - m.top - m.bottom };
}

// Full sheet dimensions (no margins) in pt — used to center a freshly-added element.
function getPageDims(page: CanvasPage): { w: number; h: number } {
  const [pw = 595, ph = 842] = PAGE_SIZES_PT[page.size] ?? [595, 842];
  return page.orientation === 'landscape' ? { w: ph, h: pw } : { w: pw, h: ph };
}

function defaultPage(overrides?: Partial<CanvasPage>): CanvasPage {
  return {
    id: uuid(),
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 36, right: 36, bottom: 36, left: 36 },
    elements: [],
    ...overrides,
  };
}

// ─── Reducer ──────────────────────────────────────────────────────────────────

function reducer(state: ReducerState, action: CanvasAction): ReducerState {
  const { present } = state;

  switch (action.type) {
    // Replace the entire canvas (e.g. the copilot's result). Pushes history so the
    // user can Ctrl+Z the AI edit. Selection is reset.
    case 'REPLACE_CANVAS':
      return pushHistory(state, { ...action.canvas, selectedElementIds: [] });

    case 'APPLY_HEADER_FOOTER_PRESET':
      return pushHistory(state, { ...present, header: action.header, footer: action.footer });

    case 'CLEAR_HEADER_FOOTER':
      return pushHistory(state, {
        ...present,
        header: { enabled: false, height: 40, elements: [] },
        footer: { enabled: false, height: 40, elements: [] },
      });

    case 'UNDO': {
      if (!state.past.length) return state;
      const prev = state.past[state.past.length - 1]!;
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: prev,
        future: [present, ...state.future],
      };
    }

    case 'REDO': {
      if (!state.future.length) return state;
      const next = state.future[0]!;
      return {
        ...state,
        past: [...state.past, present],
        present: next,
        future: state.future.slice(1),
      };
    }

    case 'ADD_ELEMENT': {
      // Only one signature field per template — a second add is a no-op
      // (the palette/drop handlers surface the toast).
      if (action.element.type === 'signature-field' && hasSignatureField(present)) return state;
      const zone = zoneFromPageId(action.pageId);

      // Center on the sheet when requested (click-add from the palette). Drag-drop
      // passes explicit drop coords and omits `center`.
      let element = action.element;
      if (action.center) {
        const selPage = present.pages.find((p) => p.id === present.selectedPageId) ?? present.pages[0];
        if (zone) {
          const zh = present[zone]?.height ?? 40;
          const pw = selPage ? getPageDims(selPage).w : 595;
          element = { ...element, x: Math.max(0, (pw - element.w) / 2), y: Math.max(0, (zh - element.h) / 2) };
        } else if (selPage) {
          const { w, h } = getPageDims(selPage);
          element = { ...element, x: Math.max(0, (w - element.w) / 2), y: Math.max(0, (h - element.h) / 2) };
        }
      }

      // Auto-select the new element so the Properties panel opens on it directly.
      if (zone) return pushHistory(state, {
        ...mapZoneElements(present, zone, (els) => [...els, element]),
        selectedElementIds: [element.id],
      });
      return pushHistory(state, {
        ...mapElements(present, action.pageId, (els) => [...els, element]),
        selectedElementIds: [element.id],
      });
    }

    case 'UPDATE_ELEMENT': {
      const zone = zoneFromPageId(action.pageId);
      if (zone) return pushHistory(state, mapZoneElements(present, zone, (els) =>
        els.map((e) => (e.id === action.elementId ? { ...e, ...action.patch } : e))));
      return pushHistory(state, mapElements(present, action.pageId, (els) =>
        els.map((e) => (e.id === action.elementId ? { ...e, ...action.patch } : e))));
    }

    case 'DELETE_ELEMENT': {
      const ids = new Set(action.elementIds);
      const zone = zoneFromPageId(action.pageId);
      if (zone) return pushHistory(state, {
        ...mapZoneElements(present, zone, (els) => els.filter((e) => !ids.has(e.id))),
        selectedElementIds: present.selectedElementIds.filter((id) => !ids.has(id)),
      });
      return pushHistory(state, {
        ...mapElements(present, action.pageId, (els) => els.filter((e) => !ids.has(e.id))),
        selectedElementIds: present.selectedElementIds.filter((id) => !ids.has(id)),
      });
    }

    case 'MOVE_ELEMENT': {
      // No-op guard: a move to the same coordinates must not pollute history
      // (it would also clear the redo stack). Keeps Undo/Redo reliable.
      const current = elementsForPageId(present, action.pageId)?.find((e) => e.id === action.elementId);
      if (current && current.x === action.x && current.y === action.y) return state;
      const zone = zoneFromPageId(action.pageId);
      if (zone) return pushHistory(state, mapZoneElements(present, zone, (els) =>
        els.map((e) => e.id === action.elementId && !e.locked ? { ...e, x: action.x, y: action.y } : e)));
      return pushHistory(state, mapElements(present, action.pageId, (els) =>
        els.map((e) => e.id === action.elementId && !e.locked ? { ...e, x: action.x, y: action.y } : e)));
    }

    case 'RESIZE_ELEMENT': {
      // No-op guard: same box → no history entry (see MOVE_ELEMENT above).
      const cur = elementsForPageId(present, action.pageId)?.find((e) => e.id === action.elementId);
      if (cur && cur.x === action.x && cur.y === action.y && cur.w === action.w && cur.h === action.h) return state;
      const zone = zoneFromPageId(action.pageId);
      if (zone) return pushHistory(state, mapZoneElements(present, zone, (els) =>
        els.map((e) => e.id === action.elementId && !e.locked
          ? { ...e, x: action.x, y: action.y, w: action.w, h: action.h } : e)));
      return pushHistory(state, mapElements(present, action.pageId, (els) =>
        els.map((e) => e.id === action.elementId && !e.locked
          ? { ...e, x: action.x, y: action.y, w: action.w, h: action.h } : e)));
    }

    case 'DUPLICATE_ELEMENT': {
      const page = present.pages.find((p) => p.id === action.pageId);
      const src = page?.elements.find((e) => e.id === action.elementId);
      if (!src) return state;
      // The signature field is unique — duplicating it is a no-op (one already exists).
      if (src.type === 'signature-field') return state;
      const copy: CanvasElement = { ...src, id: uuid(), x: src.x + 16, y: src.y + 16 };
      return pushHistory(
        state,
        {
          ...mapElements(present, action.pageId, (els) => [...els, copy]),
          selectedElementIds: [copy.id],
        },
      );
    }

    case 'GROUP_ELEMENTS': {
      const { pageId, elementIds } = action;
      if (elementIds.length < 2) return state;
      const elements = elementsForPageId(present, pageId);
      if (!elements) return state;
      const members = elements.filter((e) => elementIds.includes(e.id));
      const bb = getBoundingBox(members);
      if (!bb) return state;
      const groupId = uuid();
      const groupEl: CanvasElement = {
        id: groupId,
        type: 'conditional', // reuse conditional as group container
        x: bb.x, y: bb.y, w: bb.w, h: bb.h,
        locked: false, visible: true,
        props: {
          isGroup: true,
          memberIds: elementIds,
          children: members.map((e) => ({ ...e, x: e.x - bb.x, y: e.y - bb.y })),
        },
      };
      const memberSet = new Set(elementIds);
      return pushHistory(
        state,
        {
          ...mapElementsAny(present, pageId, (els) => [
            ...els.filter((e) => !memberSet.has(e.id)),
            groupEl,
          ]),
          selectedElementIds: [groupId],
        },
      );
    }

    case 'UNGROUP_ELEMENTS': {
      const { pageId, groupId } = action;
      const elements = elementsForPageId(present, pageId);
      const group = elements?.find((e) => e.id === groupId);
      if (!group?.props['isGroup']) return state;
      const children = (group.props['children'] as CanvasElement[]) ?? [];
      const restored = children.map((c) => ({
        ...c,
        id: uuid(),
        x: group.x + c.x,
        y: group.y + c.y,
      }));
      return pushHistory(
        state,
        {
          ...mapElementsAny(present, pageId, (els) => [
            ...els.filter((e) => e.id !== groupId),
            ...restored,
          ]),
          selectedElementIds: restored.map((e) => e.id),
        },
      );
    }

    case 'LOCK_ELEMENT':
      return pushHistory(
        state,
        mapElementsAny(present, action.pageId, (els) =>
          els.map((e) => (e.id === action.elementId ? { ...e, locked: true } : e)),
        ),
      );

    case 'UNLOCK_ELEMENT':
      return pushHistory(
        state,
        mapElementsAny(present, action.pageId, (els) =>
          els.map((e) => (e.id === action.elementId ? { ...e, locked: false } : e)),
        ),
      );

    case 'CHANGE_Z_ORDER': {
      const { pageId, elementId, direction } = action;
      return pushHistory(
        state,
        mapElementsAny(present, pageId, (els) => {
          const idx = els.findIndex((e) => e.id === elementId);
          if (idx === -1) return els;
          const arr = [...els];
          const [el] = arr.splice(idx, 1) as [CanvasElement];
          switch (direction) {
            case 'bring-to-front': arr.push(el); break;
            case 'send-to-back': arr.unshift(el); break;
            case 'bring-forward': arr.splice(Math.min(idx + 1, arr.length), 0, el); break;
            case 'send-backward': arr.splice(Math.max(idx - 1, 0), 0, el); break;
          }
          return arr;
        }),
      );
    }

    // Move an element to an explicit array index (z-order), e.g. from a
    // LayersPanel drag-to-reorder (C-11). Zone-aware.
    case 'REORDER_ELEMENT': {
      const { pageId, elementId, toIndex } = action;
      return pushHistory(
        state,
        mapElementsAny(present, pageId, (els) => {
          const from = els.findIndex((e) => e.id === elementId);
          if (from === -1) return els;
          const arr = [...els];
          const [moved] = arr.splice(from, 1) as [CanvasElement];
          const clamped = Math.max(0, Math.min(toIndex, arr.length));
          arr.splice(clamped, 0, moved);
          return arr;
        }),
      );
    }

    case 'ALIGN_ELEMENTS': {
      const { pageId, elementIds, alignment } = action;
      const elements = elementsForPageId(present, pageId);
      if (!elements) return state;
      const targets = elements.filter((e) => elementIds.includes(e.id));
      if (!targets.length) return state;
      // On a real page, a single element aligns to the print area; in a zone (or
      // with 2+ elements) align to the selection bounding box.
      const page = present.pages.find((p) => p.id === pageId);
      const bb = elementIds.length === 1 && page ? getPagePrintArea(page) : getBoundingBox(targets);
      if (!bb) return state;
      return pushHistory(
        state,
        mapElementsAny(present, pageId, (els) =>
          els.map((e) => {
            if (!elementIds.includes(e.id)) return e;
            switch (alignment) {
              case 'left':     return { ...e, x: bb.x };
              case 'right':    return { ...e, x: bb.x + bb.w - e.w };
              case 'top':      return { ...e, y: bb.y };
              case 'bottom':   return { ...e, y: bb.y + bb.h - e.h };
              case 'center-h': return { ...e, x: bb.x + (bb.w - e.w) / 2 };
              case 'center-v': return { ...e, y: bb.y + (bb.h - e.h) / 2 };
              default:         return e;
            }
          }),
        ),
      );
    }

    case 'DISTRIBUTE_ELEMENTS': {
      const { pageId, elementIds, direction } = action;
      if (elementIds.length < 3) return state;
      const elements = elementsForPageId(present, pageId);
      if (!elements) return state;
      const targets = elements
        .filter((e) => elementIds.includes(e.id))
        .sort((a, b) => (direction === 'horizontal' ? a.x - b.x : a.y - b.y));
      if (targets.length < 3) return state;
      const first = targets[0]!;
      const last = targets[targets.length - 1]!;
      const totalSpan = direction === 'horizontal'
        ? last.x + last.w - first.x
        : last.y + last.h - first.y;
      const totalSize = targets.reduce((s, e) => s + (direction === 'horizontal' ? e.w : e.h), 0);
      const gap = (totalSpan - totalSize) / (targets.length - 1);
      let cursor = direction === 'horizontal' ? first.x : first.y;
      const positions = new Map<string, number>();
      for (const el of targets) {
        positions.set(el.id, cursor);
        cursor += (direction === 'horizontal' ? el.w : el.h) + gap;
      }
      return pushHistory(
        state,
        mapElementsAny(present, pageId, (els) =>
          els.map((e) => {
            const pos = positions.get(e.id);
            if (pos === undefined) return e;
            return direction === 'horizontal' ? { ...e, x: pos } : { ...e, y: pos };
          }),
        ),
      );
    }

    case 'PASTE_ELEMENTS': {
      if (!state.clipboard?.length) return state;
      // Never paste a second signature field if one already exists.
      const dropSignature = hasSignatureField(present);
      const copies = state.clipboard
        .filter((el) => !(dropSignature && el.type === 'signature-field'))
        .map((el) => ({
          ...el,
          id: uuid(),
          x: el.x + 16,
          y: el.y + 16,
        }));
      if (!copies.length) return state;
      return pushHistory(
        state,
        {
          ...mapElements(present, action.pageId, (els) => [...els, ...copies]),
          selectedElementIds: copies.map((c) => c.id),
        },
      );
    }

    // Selection is transient UI state, NOT an edit — updating `present` directly
    // (no pushHistory) keeps it off the undo stack so Ctrl+Z reverts the last
    // EDIT, not a selection change (finding C-11).
    case 'SET_SELECTION':
      return { ...state, present: { ...present, selectedElementIds: action.elementIds } };

    // Select every element on the page (no history — selection is transient).
    case 'SELECT_ALL': {
      const page = present.pages.find((p) => p.id === action.pageId);
      if (!page) return state;
      return { ...state, present: { ...present, selectedElementIds: page.elements.map((e) => e.id) } };
    }

    case 'SET_BOUNDING_BOX_SELECTION': {
      const { pageId, x, y, w, h } = action;
      const page = present.pages.find((p) => p.id === pageId);
      if (!page) return state;
      const hit = page.elements
        .filter((e) => e.visible && !e.locked)
        .filter(
          (e) =>
            e.x < x + w && e.x + e.w > x && e.y < y + h && e.y + e.h > y,
        )
        .map((e) => e.id);
      return { ...state, present: { ...present, selectedElementIds: hit } };
    }

    case 'SET_PAGE_SIZE':
      return pushHistory(
        state,
        mapPage(present, action.pageId, (p) => ({ ...p, size: action.size })),
      );

    case 'SET_ORIENTATION':
      return pushHistory(
        state,
        mapPage(present, action.pageId, (p) => ({ ...p, orientation: action.orientation })),
      );

    case 'SET_PAGE_MARGINS':
      return pushHistory(
        state,
        mapPage(present, action.pageId, (p) => ({
          ...p,
          margins: {
            top: Math.max(0, action.margins.top ?? p.margins.top),
            right: Math.max(0, action.margins.right ?? p.margins.right),
            bottom: Math.max(0, action.margins.bottom ?? p.margins.bottom),
            left: Math.max(0, action.margins.left ?? p.margins.left),
          },
        })),
      );

    case 'ADD_PAGE': {
      const page = defaultPage(action.page);
      return pushHistory(state, {
        ...present,
        pages: [...present.pages, page],
        selectedPageId: page.id,
        selectedElementIds: [],
      });
    }

    case 'DELETE_PAGE': {
      if (present.pages.length <= 1) return state;
      const remaining = present.pages.filter((p) => p.id !== action.pageId);
      // Safety: never allow filter to wipe all pages (e.g. duplicate IDs)
      if (remaining.length === 0) return state;
      const newSelectedId = present.selectedPageId === action.pageId
        ? (remaining[0]?.id ?? null)
        : present.selectedPageId;
      return pushHistory(state, {
        ...present,
        pages: remaining,
        selectedPageId: newSelectedId,
        selectedElementIds: [],
      });
    }

    case 'DUPLICATE_PAGE': {
      const src = present.pages.find((p) => p.id === action.pageId);
      if (!src) return state;
      const copy = defaultPage({
        ...src,
        id: uuid(),
        elements: src.elements.map((e) => ({ ...e, id: uuid() })),
      });
      const srcIdx = present.pages.findIndex((p) => p.id === action.pageId);
      const pages = [...present.pages];
      pages.splice(srcIdx + 1, 0, copy);
      return pushHistory(state, {
        ...present,
        pages,
        selectedPageId: copy.id,
        selectedElementIds: [],
      });
    }

    // Switching pages is navigation, not an edit — keep it off the undo stack
    // (pushing it would also clear redo). Same rationale as SET_SELECTION.
    case 'SELECT_PAGE':
      return { ...state, present: { ...present, selectedPageId: action.pageId, selectedElementIds: [] } };

    // UI-only — no history push
    case 'COPY_SELECTION': {
      const currentPage = present.pages.find((p) => p.id === present.selectedPageId);
      if (!currentPage) return state;
      const clipboard = currentPage.elements.filter((e) =>
        present.selectedElementIds.includes(e.id),
      );
      return { ...state, clipboard: clipboard.length ? clipboard : state.clipboard };
    }

    case 'SET_GRID_CONFIG':
      return { ...state, gridConfig: { ...state.gridConfig, ...action.config } };

    case 'SET_RULER_CONFIG':
      return { ...state, rulerConfig: { ...state.rulerConfig, ...action.config } };

    case 'SET_ZONE': {
      const { zone, enabled, height } = action;
      const current: CanvasZone = present[zone] ?? { enabled: false, height: 40, elements: [] };
      return pushHistory(state, {
        ...present,
        [zone]: {
          ...current,
          ...(enabled !== undefined ? { enabled } : {}),
          ...(height !== undefined ? { height } : {}),
        },
      });
    }

    case 'SET_ACTIVE_ZONE':
      return { ...state, activeZone: action.zone };

    default: {
      const _exhaustive: never = action;
      return state;
    }
  }
}

// ─── Initial state factory ────────────────────────────────────────────────────

// Assign fresh UUIDs to any duplicate page IDs (can happen with AI-generated canvases).
function normalizePageIds(canvas: CanvasState): CanvasState {
  const seen = new Set<string>();
  let dirty = false;
  const pages = canvas.pages.map((p) => {
    if (seen.has(p.id)) {
      dirty = true;
      return { ...p, id: uuid() };
    }
    seen.add(p.id);
    return p;
  });
  if (!dirty) return canvas;
  const selectedPageId = pages.some((p) => p.id === canvas.selectedPageId)
    ? canvas.selectedPageId
    : (pages[0]?.id ?? null);
  return { ...canvas, pages, selectedPageId };
}

export function makeInitialCanvasState(overrides?: Partial<CanvasState>): CanvasState {
  const firstPage = defaultPage();
  return {
    schemaVersion: 1,
    pages: [firstPage],
    selectedPageId: firstPage.id,
    selectedElementIds: [],
    ...overrides,
  };
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export interface UseReportCanvasReturn {
  canvasState: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  currentPage: CanvasPage | null;
  selectedElements: CanvasElement[];
  selectionBoundingBox: { x: number; y: number; w: number; h: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  gridConfig: GridConfig;
  rulerConfig: RulerConfig;
  clipboard: CanvasElement[] | null;
  activeZone: 'page' | 'header' | 'footer';
}

export function useReportCanvas(initialState?: CanvasState): UseReportCanvasReturn {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    past: [],
    present: normalizePageIds(initialState ?? makeInitialCanvasState()),
    future: [],
    clipboard: null,
    gridConfig: { size: 16, visible: true, snap: true },
    rulerConfig: { visible: true, unit: 'pt' as const },
    activeZone: 'page' as const,
  }));

  const currentPage = useMemo(
    () => state.present.pages.find((p) => p.id === state.present.selectedPageId) ?? null,
    [state.present.pages, state.present.selectedPageId],
  );

  const selectedElements = useMemo(() => {
    const ids = state.present.selectedElementIds;
    if (!ids.length) return [];
    const all = [
      ...(currentPage?.elements ?? []),
      ...(state.present.header?.elements ?? []),
      ...(state.present.footer?.elements ?? []),
    ];
    return all.filter((e) => ids.includes(e.id));
  }, [currentPage, state.present.selectedElementIds, state.present.header, state.present.footer]);

  const selectionBoundingBox = useMemo(
    () => getBoundingBox(selectedElements),
    [selectedElements],
  );

  return {
    canvasState: state.present,
    dispatch,
    currentPage,
    selectedElements,
    selectionBoundingBox,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    gridConfig: state.gridConfig,
    rulerConfig: state.rulerConfig,
    clipboard: state.clipboard,
    activeZone: state.activeZone,
  };
}
