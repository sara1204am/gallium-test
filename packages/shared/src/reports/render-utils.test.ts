import { describe, it, expect } from 'vitest';
import {
  resolvePath,
  interpolateTokens,
  evaluateConditional,
  formatPageNumber,
  computeBarcodeGeometry,
  formatNumberValue,
  resolveCellColor,
  translateLabel,
  translateCanvasLabels,
} from './render-utils';
import type { CanvasElement, CanvasState } from '../types/reports';

describe('resolveCellColor', () => {
  const rules = [
    { condition: '{{value}} === 0', color: '#f59e0b' },
    { condition: '{{value}} < 0', color: '#dc2626' },
    { condition: '{{value}} > 0', color: '#16a34a' },
  ];
  it('returns the first matching rule color (value bound to the cell)', () => {
    expect(resolveCellColor(rules, 0, {})).toBe('#f59e0b');
    expect(resolveCellColor(rules, -5, {})).toBe('#dc2626');
    expect(resolveCellColor(rules, 42, {})).toBe('#16a34a');
  });
  it('can reference other row fields', () => {
    expect(resolveCellColor([{ condition: '{{stock}} === 0', color: '#dc2626' }], 'x', { stock: 0 })).toBe('#dc2626');
  });
  it('returns undefined when nothing matches or there are no rules', () => {
    expect(resolveCellColor([{ condition: '{{value}} > 100', color: '#000' }], 5, {})).toBeUndefined();
    expect(resolveCellColor(undefined, 5, {})).toBeUndefined();
    expect(resolveCellColor([], 5, {})).toBeUndefined();
  });
});

describe('formatNumberValue', () => {
  it('applies decimals + thousands separator', () => {
    expect(formatNumberValue(1234.5, { decimals: 2, thousandsSeparator: true })).toBe('1,234.50');
    expect(formatNumberValue(1234.5, { decimals: 0, thousandsSeparator: true })).toBe('1,235');
    expect(formatNumberValue(1234.5, { decimals: 2, thousandsSeparator: false })).toBe('1234.50');
  });

  it('wraps with prefix/suffix and places the sign before the prefix', () => {
    expect(formatNumberValue(1234.5, { decimals: 2, thousandsSeparator: true, prefix: '$' })).toBe('$1,234.50');
    expect(formatNumberValue(50, { decimals: 0, suffix: ' USD' })).toBe('50 USD');
    expect(formatNumberValue(-1234.5, { decimals: 2, thousandsSeparator: true, prefix: '$' })).toBe('-$1,234.50');
  });

  it('honors showSign for positives (negatives always show -)', () => {
    expect(formatNumberValue(5, { decimals: 0, showSign: true })).toBe('+5');
    expect(formatNumberValue(-5, { decimals: 0, showSign: true })).toBe('-5');
    expect(formatNumberValue(0, { decimals: 0, showSign: true })).toBe('0');
  });

  it('parses string numerics and returns "" for empty/NaN', () => {
    expect(formatNumberValue('42', { decimals: 1 })).toBe('42.0');
    expect(formatNumberValue('', {})).toBe('');
    expect(formatNumberValue(null, {})).toBe('');
    expect(formatNumberValue('abc', {})).toBe('');
  });
});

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
