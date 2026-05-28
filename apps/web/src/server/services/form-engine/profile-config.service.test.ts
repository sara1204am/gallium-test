import { describe, expect, it } from 'vitest';
import { mergeOverrides, applyOverrides } from './profile-config.service';
import type { FormField } from '@ga10/shared';

// ─── mergeOverrides ───────────────────────────────────────────────────────────

describe('mergeOverrides', () => {
  it('user override wins over role override (first item in sorted-by-priority-desc array wins)', () => {
    // loadProfileConfigs orders by priority desc, so user (100) comes before role (50)
    const result = mergeOverrides([
      { fieldOverrides: { nombre: { required: true } }, sectionOverrides: {} },  // user, priority 100
      { fieldOverrides: { nombre: { required: false } }, sectionOverrides: {} }, // role, priority 50
    ]);

    expect(result.mergedFieldOverrides['nombre']?.required).toBe(true);
  });

  it('role override wins over office override', () => {
    const result = mergeOverrides([
      { fieldOverrides: { nombre: { visible: true } }, sectionOverrides: {} },  // role, priority 50
      { fieldOverrides: { nombre: { visible: false } }, sectionOverrides: {} }, // office, priority 10
    ]);

    expect(result.mergedFieldOverrides['nombre']?.visible).toBe(true);
  });

  it('merges non-conflicting properties from multiple configs', () => {
    const result = mergeOverrides([
      { fieldOverrides: { nombre: { required: true } }, sectionOverrides: {} },
      { fieldOverrides: { nombre: { visible: false } }, sectionOverrides: {} },
    ]);

    // First wins for required; second wins for visible (not yet set by first)
    expect(result.mergedFieldOverrides['nombre']?.required).toBe(true);
    expect(result.mergedFieldOverrides['nombre']?.visible).toBe(false);
  });

  it('returns empty overrides when no configs', () => {
    const result = mergeOverrides([]);
    expect(result.mergedFieldOverrides).toEqual({});
    expect(result.mergedSectionOverrides).toEqual({});
  });

  it('merges section overrides with same priority logic', () => {
    const result = mergeOverrides([
      { fieldOverrides: {}, sectionOverrides: { personal: { collapsed: false } } },
      { fieldOverrides: {}, sectionOverrides: { personal: { collapsed: true } } },
    ]);

    expect(result.mergedSectionOverrides['personal']?.collapsed).toBe(false);
  });
});

// ─── applyOverrides ───────────────────────────────────────────────────────────

function makeField(name: string, extra: Partial<FormField> = {}): FormField {
  return { name, type: 'text', ...extra } as FormField;
}

describe('applyOverrides', () => {
  it('filters out fields where visible=false', () => {
    const schema = [makeField('nombre'), makeField('edad')];
    const result = applyOverrides(schema, {
      mergedFieldOverrides: { nombre: { visible: false } },
      mergedSectionOverrides: {},
    });

    expect(result.map(f => f.name)).toEqual(['edad']);
  });

  it('keeps all fields when no overrides', () => {
    const schema = [makeField('nombre'), makeField('edad')];
    const result = applyOverrides(schema, {
      mergedFieldOverrides: {},
      mergedSectionOverrides: {},
    });

    expect(result).toHaveLength(2);
  });

  it('sets required from override', () => {
    const schema = [makeField('nombre', { required: false })];
    const result = applyOverrides(schema, {
      mergedFieldOverrides: { nombre: { required: true } },
      mergedSectionOverrides: {},
    });

    expect(result[0]?.required).toBe(true);
  });

  it('does not modify fields that have no override', () => {
    const schema = [makeField('nombre'), makeField('edad', { required: true })];
    const result = applyOverrides(schema, {
      mergedFieldOverrides: { nombre: { required: false } },
      mergedSectionOverrides: {},
    });

    expect(result[1]?.required).toBe(true);
  });

  it('visible=true keeps the field (no filter)', () => {
    const schema = [makeField('nombre'), makeField('edad')];
    const result = applyOverrides(schema, {
      mergedFieldOverrides: { nombre: { visible: true } },
      mergedSectionOverrides: {},
    });

    expect(result.map(f => f.name)).toEqual(['nombre', 'edad']);
  });
});
