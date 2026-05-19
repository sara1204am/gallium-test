import Dexie, { type Table } from 'dexie';
import type { Suggestion } from '@/lib/api/ai';

interface FieldFrequencyRow {
  id?: number;
  field: string;
  value: string;
  // Stable key: sorted, non-empty context field names joined by comma.
  // Coarse enough that the same form structure reuses the same cache.
  context: string;
  count: number;
  lastSeen: number;
}

interface FieldCorrelationRow {
  id?: number;
  fieldA: string;
  valueA: string;
  fieldB: string;
  valueB: string;
  count: number;
}

interface UserBehaviorPatternRow {
  id?: number;
  userId: string;
  // JSON-encoded {field, value, context} pattern key
  pattern: string;
  frequency: number;
  lastSeen: number;
}

class SuggestionCacheDb extends Dexie {
  fieldFrequency!: Table<FieldFrequencyRow, number>;
  fieldCorrelation!: Table<FieldCorrelationRow, number>;
  userBehaviorPattern!: Table<UserBehaviorPatternRow, number>;

  constructor() {
    super('ga10_suggestion_engine');
    this.version(1).stores({
      fieldFrequency: '++id, field, [field+context+value], lastSeen',
      fieldCorrelation: '++id, [fieldA+fieldB], [fieldA+valueA+fieldB+valueB]',
      userBehaviorPattern: '++id, userId, [userId+pattern]',
    });
  }
}

function makeContextKey(context: Record<string, unknown>): string {
  return Object.entries(context)
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([k]) => k)
    .sort()
    .join(',');
}

class LocalSuggestionEngine {
  private readonly db: SuggestionCacheDb;

  constructor() {
    this.db = new SuggestionCacheDb();
  }

  async getSuggestions(
    field: string,
    context: Record<string, unknown>,
  ): Promise<Suggestion[]> {
    const contextKey = makeContextKey(context);
    const rows = await this.db.fieldFrequency
      .where('[field+context+value]')
      .between([field, contextKey, Dexie.minKey], [field, contextKey, Dexie.maxKey])
      .toArray();

    return rows
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((r) => ({
        value: r.value,
        // Normalise count to a 0–1 confidence score (saturates at 10 selections)
        confidence: Math.min(r.count / 10, 1),
      }));
  }

  async recordSelection(
    field: string,
    value: string,
    context: Record<string, unknown>,
  ): Promise<void> {
    const contextKey = makeContextKey(context);
    const existing = await this.db.fieldFrequency
      .where('[field+context+value]')
      .equals([field, contextKey, value])
      .first();

    if (existing?.id !== undefined) {
      await this.db.fieldFrequency.update(existing.id, {
        count: existing.count + 1,
        lastSeen: Date.now(),
      });
    } else {
      await this.db.fieldFrequency.add({
        field,
        value,
        context: contextKey,
        count: 1,
        lastSeen: Date.now(),
      });
    }

    // Record pairwise correlations between this field and all other filled fields
    for (const [otherField, otherValue] of Object.entries(context)) {
      if (!otherValue || typeof otherValue !== 'string' || otherField === field) continue;
      const existing = await this.db.fieldCorrelation
        .where('[fieldA+valueA+fieldB+valueB]')
        .equals([field, value, otherField, otherValue])
        .first();
      if (existing?.id !== undefined) {
        await this.db.fieldCorrelation.update(existing.id, { count: existing.count + 1 });
      } else {
        await this.db.fieldCorrelation.add({ fieldA: field, valueA: value, fieldB: otherField, valueB: otherValue, count: 1 });
      }
    }
  }

  async clear(): Promise<void> {
    await Promise.all([
      this.db.fieldFrequency.clear(),
      this.db.fieldCorrelation.clear(),
      this.db.userBehaviorPattern.clear(),
    ]);
  }
}

// Module-level singleton — safe in browser; SSR is guarded by 'use client' at callsites.
export const suggestionCache = new LocalSuggestionEngine();
