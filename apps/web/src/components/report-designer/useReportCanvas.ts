'use client';

// Report Designer — the canvas editing hook.
//
// RD-1. Holds the mutable `ReportCanvas` for the designer and exposes typed
// mutators the canvas / bands / palette / inspector call. Pure state — no
// network. The designer page wires the result to the save mutation.

import { useCallback, useMemo, useState } from 'react';
import type {
  Band,
  BandKind,
  PageConfig,
  ReportCanvas,
  ReportElement,
  ReportElementType,
} from '@ga10/shared';

/** A canvas-local element address: which band, which element id. */
export interface ElementAddress {
  bandKind: BandKind;
  elementId: string;
}

/** Default geometry for a freshly-created element of a given type. */
function defaultBox(type: ReportElementType): { w: number; h: number } {
  switch (type) {
    case 'table':
      return { w: 480, h: 120 };
    case 'chart':
      return { w: 320, h: 200 };
    case 'kpi':
      return { w: 180, h: 80 };
    case 'image':
      return { w: 160, h: 120 };
    case 'subreport':
      return { w: 360, h: 160 };
    case 'shape':
      return { w: 200, h: 4 };
    case 'pageBreak':
      return { w: 540, h: 8 };
    case 'field':
      return { w: 160, h: 24 };
    default:
      return { w: 220, h: 28 };
  }
}

/**
 * Build a fresh element of `type` with sensible defaults. Every variant of the
 * discriminated union is constructed explicitly so the result is fully typed
 * (no `as` casts, no `any`).
 */
/** UUID-v4 fallback for non-secure contexts where crypto.randomUUID may not exist. */
function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function makeElement(
  type: ReportElementType,
  x: number,
  y: number,
): ReportElement {
  const id = randomId();
  const { w, h } = defaultBox(type);
  const base = { id, x, y, w, h };
  switch (type) {
    case 'label':
    case 'text':
      return { ...base, type: 'label', text: 'reportDesigner.palette.label' };
    case 'field':
      return {
        ...base,
        type: 'field',
        binding: { dataSourceId: '', column: '' },
      };
    case 'table':
      return { ...base, type: 'table', dataSourceId: '', columns: [] };
    case 'chart':
      return {
        ...base,
        type: 'chart',
        chartType: 'bar',
        dataSourceId: '',
        categoryColumn: '',
        valueColumns: [],
      };
    case 'kpi':
      return {
        ...base,
        type: 'kpi',
        binding: { variable: '' },
        label: 'reportDesigner.palette.kpi',
      };
    case 'image':
      return { ...base, type: 'image', fit: 'contain' };
    case 'shape':
      return { ...base, type: 'shape', shape: 'rectangle' };
    case 'subreport':
      return { ...base, type: 'subreport', reportDefinitionId: '' };
    case 'pageBreak':
      return { ...base, type: 'pageBreak' };
    default: {
      // Exhaustiveness guard — a new element type forces a compile error here.
      const _never: never = type;
      throw new Error(`Unhandled element type: ${String(_never)}`);
    }
  }
}

/** The mutator surface the canvas hook returns. */
export interface ReportCanvasController {
  canvas: ReportCanvas;
  dirty: boolean;
  /** Replace the whole canvas (template clone / AI suggestion / load). */
  replaceCanvas: (next: ReportCanvas) => void;
  /** Mark the canvas as clean after a successful save. */
  markClean: () => void;
  /** Add a new element of `type` to a band. Returns the new element id. */
  addElement: (bandKind: BandKind, type: ReportElementType, x?: number, y?: number) => string;
  /** Remove an element from its band. */
  removeElement: (addr: ElementAddress) => void;
  /** Patch an element's geometry / style / props. */
  updateElement: (addr: ElementAddress, patch: Partial<ReportElement>) => void;
  /** Move an element to a different band, preserving geometry. */
  moveElementToBand: (addr: ElementAddress, target: BandKind) => void;
  /** Set a band's height. */
  setBandHeight: (bandKind: BandKind, height: number) => void;
  /** Set the data source a detail band repeats over. */
  setBandRepeatsOver: (bandKind: BandKind, dataSourceId: string | undefined) => void;
  /** Patch page configuration. */
  updatePage: (patch: Partial<PageConfig>) => void;
  /** Set the canvas's data sources. */
  setDataSources: (sources: ReportCanvas['dataSources']) => void;
}

function patchBand(
  canvas: ReportCanvas,
  bandKind: BandKind,
  fn: (band: Band) => Band,
): ReportCanvas {
  return {
    ...canvas,
    bands: canvas.bands.map((b) => (b.kind === bandKind ? fn(b) : b)),
  };
}

/**
 * The canvas editing hook. `initial` seeds the state; callers re-seed via
 * {@link ReportCanvasController.replaceCanvas} when loading a definition.
 */
export function useReportCanvas(initial: ReportCanvas): ReportCanvasController {
  const [canvas, setCanvas] = useState<ReportCanvas>(initial);
  const [dirty, setDirty] = useState(false);

  const mutate = useCallback(
    (fn: (c: ReportCanvas) => ReportCanvas) => {
      setCanvas((c) => fn(c));
      setDirty(true);
    },
    [],
  );

  const replaceCanvas = useCallback((next: ReportCanvas) => {
    setCanvas(next);
    setDirty(false);
  }, []);

  const markClean = useCallback(() => setDirty(false), []);

  const addElement = useCallback(
    (bandKind: BandKind, type: ReportElementType, x = 16, y = 8): string => {
      const el = makeElement(type, x, y);
      mutate((c) =>
        patchBand(c, bandKind, (b) => ({
          ...b,
          elements: [...b.elements, el],
        })),
      );
      return el.id;
    },
    [mutate],
  );

  const removeElement = useCallback(
    (addr: ElementAddress) => {
      mutate((c) =>
        patchBand(c, addr.bandKind, (b) => ({
          ...b,
          elements: b.elements.filter((e) => e.id !== addr.elementId),
        })),
      );
    },
    [mutate],
  );

  const updateElement = useCallback(
    (addr: ElementAddress, patch: Partial<ReportElement>) => {
      mutate((c) =>
        patchBand(c, addr.bandKind, (b) => ({
          ...b,
          elements: b.elements.map((e) =>
            e.id === addr.elementId
              ? // The patch is a partial of the same discriminated-union member;
                // `type` is never patched so the merge stays well-formed.
                ({ ...e, ...patch } as ReportElement)
              : e,
          ),
        })),
      );
    },
    [mutate],
  );

  const moveElementToBand = useCallback(
    (addr: ElementAddress, target: BandKind) => {
      if (addr.bandKind === target) return;
      mutate((c) => {
        const src = c.bands.find((b) => b.kind === addr.bandKind);
        const el = src?.elements.find((e) => e.id === addr.elementId);
        if (!el) return c;
        return {
          ...c,
          bands: c.bands.map((b) => {
            if (b.kind === addr.bandKind) {
              return { ...b, elements: b.elements.filter((e) => e.id !== addr.elementId) };
            }
            if (b.kind === target) {
              return { ...b, elements: [...b.elements, el] };
            }
            return b;
          }),
        };
      });
    },
    [mutate],
  );

  const setBandHeight = useCallback(
    (bandKind: BandKind, height: number) => {
      mutate((c) =>
        patchBand(c, bandKind, (b) => ({ ...b, height: Math.max(8, height) })),
      );
    },
    [mutate],
  );

  const setBandRepeatsOver = useCallback(
    (bandKind: BandKind, dataSourceId: string | undefined) => {
      mutate((c) =>
        patchBand(c, bandKind, (b) => ({ ...b, repeatsOver: dataSourceId })),
      );
    },
    [mutate],
  );

  const updatePage = useCallback(
    (patch: Partial<PageConfig>) => {
      mutate((c) => ({ ...c, page: { ...c.page, ...patch } }));
    },
    [mutate],
  );

  const setDataSources = useCallback(
    (sources: ReportCanvas['dataSources']) => {
      mutate((c) => ({ ...c, dataSources: sources }));
    },
    [mutate],
  );

  return useMemo(
    () => ({
      canvas,
      dirty,
      replaceCanvas,
      markClean,
      addElement,
      removeElement,
      updateElement,
      moveElementToBand,
      setBandHeight,
      setBandRepeatsOver,
      updatePage,
      setDataSources,
    }),
    [
      canvas,
      dirty,
      replaceCanvas,
      markClean,
      addElement,
      removeElement,
      updateElement,
      moveElementToBand,
      setBandHeight,
      setBandRepeatsOver,
      updatePage,
      setDataSources,
    ],
  );
}
