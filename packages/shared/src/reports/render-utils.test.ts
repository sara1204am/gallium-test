import { describe, it, expect } from 'vitest';
import {
  resolvePath,
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
  translateLabel,
  translateCanvasLabels,
} from './render-utils';
import type { CanvasElement, CanvasState } from '../types/reports';

describe('resolvePath / interpolateTokens', () => {
  it('resolves nested paths', () => {
    expect(resolvePath('a.b.c', { a: { b: { c: 7 } } })).toBe(7);
    expect(resolvePath('a.x', { a: {} })).toBeUndefined();
  });

  it('interpolates data tokens and blanks unknowns', () => {
    expect(interpolateTokens('Hola {{name}} ({{age}})', { name: 'Ada', age: 30 })).toBe('Hola Ada (30)');
    expect(interpolateTokens('{{missing}}', {})).toBe('');
  });
});

describe('evaluateConditional', () => {
  it('defaults to true on empty expression', () => {
    expect(evaluateConditional(undefined, {})).toBe(true);
    expect(evaluateConditional('', {})).toBe(true);
  });

  it('evaluates equality after token interpolation', () => {
    expect(evaluateConditional('{{status}} === active', { status: 'active' })).toBe(true);
    expect(evaluateConditional('{{status}} === active', { status: 'inactive' })).toBe(false);
    expect(evaluateConditional('{{status}} !== active', { status: 'inactive' })).toBe(true);
  });

  it('evaluates numeric comparisons', () => {
    expect(evaluateConditional('{{age}} >= 18', { age: 21 })).toBe(true);
    expect(evaluateConditional('{{age}} < 18', { age: 21 })).toBe(false);
  });

  it('treats a single truthy token correctly', () => {
    expect(evaluateConditional('{{flag}}', { flag: true })).toBe(true);
    expect(evaluateConditional('{{flag}}', { flag: false })).toBe(false);
    expect(evaluateConditional('{{flag}}', { flag: '' })).toBe(false);
  });
});

describe('formatPageNumber', () => {
  it('renders just the number by default', () => {
    expect(formatPageNumber({}, 3, 10)).toBe('3');
  });

  it('honors the n/total format', () => {
    expect(formatPageNumber({ format: 'n/total' }, 3, 10)).toBe('3 / 10');
  });

  it('wraps with prefix and suffix', () => {
    expect(formatPageNumber({ prefix: 'Página ', suffix: ' —' }, 2, 5)).toBe('Página 2 —');
  });
});

describe('computeBarcodeGeometry', () => {
  it('produces non-empty bar geometry and keeps the text', () => {
    const g = computeBarcodeGeometry('ABC123', 60);
    expect(g.bars.length).toBeGreaterThan(0);
    expect(g.text).toBe('ABC123');
    expect(g.barHeight).toBe(44);
  });

  it('is deterministic for the same value', () => {
    expect(computeBarcodeGeometry('X', 40)).toEqual(computeBarcodeGeometry('X', 40));
  });
});

describe('translateLabel', () => {
  const messages = {
    quickLink: { enable: 'Habilitar', revokeConfirm: '¿Revocar?' },
    login: { emailLabel: 'Correo' },
    Total: 'Suma', // top-level collision with a literal word
  } as Record<string, unknown>;

  it('resolves a flat key', () => {
    expect(translateLabel('quickLink.enable', messages)).toBe('Habilitar');
  });

  it('resolves a nested dotted key', () => {
    expect(translateLabel('login.emailLabel', messages)).toBe('Correo');
  });

  it('returns literal text when the key does not exist', () => {
    expect(translateLabel('Enabled User', messages)).toBe('Enabled User');
    expect(translateLabel('Reporte mensual', messages)).toBe('Reporte mensual');
  });

  it('returns literal text containing a period that is not a key', () => {
    expect(translateLabel('Done. Next step.', messages)).toBe('Done. Next step.');
  });

  it('never translates a string holding a {{token}} (it is a data template)', () => {
    expect(translateLabel('Hola {{name}}', messages)).toBe('Hola {{name}}');
  });

  it('returns the value when a partial path resolves to a non-string', () => {
    // `quickLink` resolves to an object → not a string → keep literal.
    expect(translateLabel('quickLink', messages)).toBe('quickLink');
  });

  it('is a no-op without a catalog', () => {
    expect(translateLabel('quickLink.enable', undefined)).toBe('quickLink.enable');
  });
});

describe('translateCanvasLabels', () => {
  const messages = {
    reports: { field: { name: 'Nombre', amount: 'Monto' }, title: 'Reporte' },
  } as Record<string, unknown>;

  function el(partial: Partial<CanvasElement>): CanvasElement {
    return {
      id: 'e1', type: 'text', x: 0, y: 0, w: 10, h: 10,
      locked: false, visible: true, props: {}, ...partial,
    };
  }

  function canvas(elements: CanvasElement[], extra: Partial<CanvasState> = {}): CanvasState {
    return {
      schemaVersion: 1,
      pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 }, elements }],
      selectedPageId: 'p1',
      selectedElementIds: [],
      ...extra,
    };
  }

  it('translates a text element content key but leaves literals + tokens', () => {
    const out = translateCanvasLabels(
      canvas([
        el({ id: 'a', props: { content: 'reports.title' } }),
        el({ id: 'b', props: { content: 'Texto normal' } }),
        el({ id: 'c', props: { content: 'Hola {{name}}' } }),
      ]),
      messages,
    );
    expect(out.pages[0]!.elements[0]!.props['content']).toBe('Reporte');
    expect(out.pages[0]!.elements[1]!.props['content']).toBe('Texto normal');
    expect(out.pages[0]!.elements[2]!.props['content']).toBe('Hola {{name}}');
  });

  it('translates table column headers (object columns)', () => {
    const out = translateCanvasLabels(
      canvas([
        el({ id: 't', type: 'table', props: { columns: [
          { field: 'n', header: 'reports.field.name' },
          { field: 'x', header: 'Edad' },
        ] } }),
      ]),
      messages,
    );
    const cols = out.pages[0]!.elements[0]!.props['columns'] as Array<{ header: string }>;
    expect(cols[0]!.header).toBe('Nombre');
    expect(cols[1]!.header).toBe('Edad');
  });

  it('translates chart label, signature caption, and header/footer zones', () => {
    const out = translateCanvasLabels(
      canvas(
        [el({ id: 'ch', type: 'chart', props: { label: 'reports.field.amount' } })],
        {
          header: { enabled: true, height: 40, elements: [el({ id: 'h', props: { content: 'reports.title' } })] },
          footer: { enabled: true, height: 40, elements: [el({ id: 'f', type: 'signature', props: { caption: 'reports.field.name' } })] },
        },
      ),
      messages,
    );
    expect(out.pages[0]!.elements[0]!.props['label']).toBe('Monto');
    expect(out.header!.elements[0]!.props['content']).toBe('Reporte');
    expect(out.footer!.elements[0]!.props['caption']).toBe('Nombre');
  });

  it('recurses into conditional children', () => {
    const out = translateCanvasLabels(
      canvas([
        el({ id: 'cond', type: 'conditional', props: {
          children: [el({ id: 'inner', props: { content: 'reports.title' } })],
        } }),
      ]),
      messages,
    );
    const children = out.pages[0]!.elements[0]!.props['children'] as CanvasElement[];
    expect(children[0]!.props['content']).toBe('Reporte');
  });

  it('is a no-op without a catalog', () => {
    const input = canvas([el({ props: { content: 'reports.title' } })]);
    expect(translateCanvasLabels(input, undefined)).toBe(input);
  });
});
