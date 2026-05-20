'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  ModelMeta,
  RelationPath,
  CustomQueryDefinition,
  ColumnMeta,
} from '@ga10/shared';

// ─── Debounce Hook ──────────────────────────────────────────────────────────

function useDebouncedValue<T>(value: T, delay: number = 300): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

// ─── Static Relation Paths Fallback ──────────────────────────────────────────

/**
 * Calculates all statically-valid connectable relation paths (length 2 to 5)
 * starting from the primary selected model and connecting to other selected models,
 * without circular steps, using the schema dictionary relations.
 */
export function getStaticRelationPaths(
  schema: Record<string, ModelMeta>,
  selectedModels: string[]
): RelationPath[] {
  if (selectedModels.length < 2) return [];
  const primaryModel = selectedModels[0];
  if (!primaryModel || !schema[primaryModel]) return [];

  const paths: RelationPath[] = [];

  function dfs(currentPath: string[], visited: Set<string>) {
    if (currentPath.length > 5) return;
    if (currentPath.length >= 2) {
      paths.push([...currentPath]);
    }
    const currentModelName = currentPath[currentPath.length - 1];
    const meta = currentModelName ? schema[currentModelName] : undefined;
    if (!meta) return;

    for (const rel of meta.relations || []) {
      if (selectedModels.includes(rel) && !visited.has(rel)) {
        visited.add(rel);
        dfs([...currentPath, rel], visited);
        visited.delete(rel);
      }
    }
  }

  dfs([primaryModel], new Set([primaryModel]));
  return paths;
}

// ─── TanStack Query Hooks ───────────────────────────────────────────────────

/**
 * Hook to fetch the allowed reportable schema definitions.
 */
export function useReportSchema() {
  return useQuery({
    queryKey: ['report-query-builder-schema'],
    queryFn: async (): Promise<{ schema: Record<string, ModelMeta> }> => {
      const res = await fetch('/api/reports/query-builder/schema');
      if (!res.ok) {
        throw new Error('Failed to load reportable schema');
      }
      return res.json();
    },
  });
}

/**
 * Hook to fetch a single custom query definition by ID.
 */
export function useQueryDefinition(id: string | null) {
  return useQuery({
    queryKey: ['query-definition', id],
    queryFn: async (): Promise<CustomQueryDefinition> => {
      if (!id) throw new Error('ID required to fetch definition');
      const res = await fetch(`/api/reports/query-builder/definitions/${id}`);
      if (!res.ok) {
        throw new Error('Failed to fetch query definition');
      }
      return res.json();
    },
    enabled: !!id,
  });
}

/**
 * Hook to fetch the computed columns of a dynamic query definition.
 */
export function useQueryDefinitionColumns(id: string | null) {
  return useQuery({
    queryKey: ['query-definition-columns', id],
    queryFn: async (): Promise<ColumnMeta[]> => {
      if (!id) return [];
      const res = await fetch(`/api/reports/query-builder/definitions/${id}/columns`);
      if (!res.ok) {
        throw new Error('Failed to fetch custom columns');
      }
      return res.json();
    },
    enabled: !!id,
  });
}

/**
 * Hook to suggest relation paths using AI with a debounced models dependency
 * and automatic local static connectable path fallback.
 */
export function useAiRelations(models: string[]) {
  const debouncedModels = useDebouncedValue(models, 500);
  const { data: schemaData } = useReportSchema();
  const schema = schemaData?.schema || {};

  const isEnabled = debouncedModels.length >= 2;

  return useQuery({
    queryKey: ['ai-suggest-relations', debouncedModels],
    queryFn: async (): Promise<{ paths: RelationPath[]; isFallback: boolean }> => {
      try {
        const res = await fetch('/api/reports/ai/suggest-relations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ models: debouncedModels }),
        });
        if (!res.ok) {
          throw new Error(`AI suggestion service returned status ${res.status}`);
        }
        const data = await res.json();
        return { paths: data.paths || [], isFallback: false };
      } catch (err) {
        console.warn('AI suggestion failed, falling back to static path generation:', err);
        const staticPaths = getStaticRelationPaths(schema, debouncedModels);
        return { paths: staticPaths, isFallback: true };
      }
    },
    enabled: isEnabled,
  });
}

/**
 * Hook to create or update a custom query definition (POST / PUT).
 */
export function useSaveQueryDefinition() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      definition,
    }: {
      id?: string;
      definition: Omit<CustomQueryDefinition, 'id'>;
    }): Promise<CustomQueryDefinition> => {
      const url = id
        ? `/api/reports/query-builder/definitions/${id}`
        : '/api/reports/query-builder/definitions';
      const method = id ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(definition),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(
          errorData?.error?.message || errorData?.message || `Failed to save query definition: ${res.statusText}`
        );
      }

      return res.json();
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['query-definition', saved.id] });
      void queryClient.invalidateQueries({ queryKey: ['query-definition-columns', saved.id] });
      void queryClient.invalidateQueries({ queryKey: ['report-definitions'] });
    },
  });
}
