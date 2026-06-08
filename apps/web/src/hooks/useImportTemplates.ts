'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createTemplate,
  deleteTemplate,
  listTemplates,
  updateTemplate,
  type CreateTemplateInput,
  type UpdateTemplateInput,
} from '@/lib/api/admin-import';
import { importKeys } from './useImportWizard';

export function useImportTemplates(entityType?: string) {
  return useQuery({
    queryKey: importKeys.templates(entityType),
    queryFn: () => listTemplates(entityType),
    enabled: entityType !== undefined || true,
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTemplateInput) => createTemplate(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...importKeys.all, 'templates'] });
    },
  });
}

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTemplateInput }) => updateTemplate(id, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...importKeys.all, 'templates'] });
    },
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteTemplate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...importKeys.all, 'templates'] });
    },
  });
}
